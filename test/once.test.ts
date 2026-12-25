import test from "node:test";
import assert from "node:assert/strict";
import { Once, type Intent, type Transport } from "../src/index.ts";
import { Journal, reconcile } from "../src/recovery.ts";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const i = { reference: "inv", asset: "xlm", recipient: "B", amount: 10n };
function fixture() {
  const events: string[] = [];
  const receipts = new Map<string, Intent>();
  const t: Transport & { payer: string; contract: string } = {
    payer: "A",
    contract: "once",
    async prepare(input, c) {
      events.push("prepare");
      return {
        hash: input.reference,
        channel: c,
        sequence: "1",
        submit: async () => {
          events.push("submit");
          receipts.set(input.reference, input);
        },
      };
    },
    async poll() {
      events.push("poll");
      return "SUCCESS";
    },
    async receipt(input) {
      events.push("receipt");
      const r = receipts.get(input.reference);
      return r ? { ...r, ledger: 2 } : null;
    },
  };
  return { t, events };
}
test("concurrent requests share one durable reservation", async () => {
  const { t, events } = fixture();
  const sdk = new Once(t, ["a", "b"], ":memory:");
  await Promise.all(Array.from({ length: 10 }, () => sdk.pay(i)));
  assert.equal(events.filter((x) => x === "submit").length, 1);
  for (const change of [{ recipient: "E" }, { asset: "Y" }, { amount: 2n }])
    await assert.rejects(sdk.pay({ ...i, ...change }), /conflict/);
  sdk.close();
});
test("on restart unknown outcomes poll before any submission", async () => {
  const dir = mkdtempSync(join(tmpdir(), "once-"));
  const f = join(dir, "test.db");
  const { t, events } = fixture();
  const sdk = new Once(t, ["a"], f);
  const poll = t.poll;
  t.poll = async () => {
    throw Error("offline");
  };
  await assert.rejects(sdk.pay(i), /offline/);
  sdk.close();
  t.poll = poll;
  const restored = new Once(t, ["a"], f);
  assert.equal((await restored.recover())[0].state, "settled");
  assert.deepEqual(events, ["prepare", "submit", "poll", "receipt"]);
  restored.close();
  rmSync(dir, { recursive: true });
});
test("missing transaction and receipt never trigger a new transfer", async () => {
  const { t, events } = fixture();
  t.poll = async () => "NOT_FOUND";
  const j = new Journal(":memory:");
  assert.equal(
    (await reconcile(t, j, i, { hash: "x", sequence: "1", channel: "a" }))
      .state,
    "unknown",
  );
  assert.deepEqual(events, []);
  j.close();
});
test("failed transaction is terminal even if caller retries", async () => {
  const { t, events } = fixture();
  t.poll = async () => "FAILED";
  t.receipt = async () => null;
  const sdk = new Once(t, ["a"], ":memory:");
  await assert.rejects(sdk.pay(i), /failed/);
  await assert.rejects(sdk.pay(i), /Previously failed/);
  assert.equal(events.filter((x) => x === "submit").length, 1);
  sdk.close();
});
test("channel is exclusive until its sequence resolves", async () => {
  const { t } = fixture();
  const prepare = t.prepare;
  let active = false;
  t.prepare = async (input, c) => {
    assert.equal(active, false);
    active = true;
    return prepare(input, c);
  };
  const poll = t.poll;
  t.poll = async (h) => {
    active = false;
    return poll(h);
  };
  const sdk = new Once(t, ["a"], ":memory:");
  await Promise.all(
    ["x", "y", "z"].map((reference) => sdk.pay({ ...i, reference })),
  );
  sdk.close();
});
test("bad sequence and unavailable lookup block channel reuse without rebuilding", async () => {
  const { t, events } = fixture();
  const prepare = t.prepare;
  t.prepare = async (i, c) => ({
    ...(await prepare(i, c)),
    submit: async () => {
      throw Error("tx_bad_seq");
    },
  });
  t.poll = async () => {
    events.push("poll");
    throw Error("RPC unavailable");
  };
  const sdk = new Once(t, ["a"], ":memory:");
  await assert.rejects(sdk.pay(i), /RPC unavailable/);
  await assert.rejects(
    sdk.pay({ ...i, reference: "other" }),
    /pending recovery/,
  );
  await assert.rejects(sdk.pay(i), /RPC unavailable/);
  assert.deepEqual(events, ["prepare", "poll", "poll"]);
  sdk.close();
});
