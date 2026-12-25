import { Once } from "../src/index.ts";
import { payment, chain, channels, recipient } from "./client.ts";
import { server } from "./wallet.ts";
import { Keypair, xdr } from "@stellar/stellar-sdk";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { writeFileSync, rmSync } from "node:fs";
const file = ".once.sqlite";
const once = new Once(chain, channels, file);
const original = chain.prepare.bind(chain);
const prefix = process.argv[2] || randomUUID();
if (process.argv[2]) {
  chain.prepare = async (i, c) => {
    const a = await original(i, c);
    return {
      ...a,
      submit: async () => {
        await a.submit();
        process.kill(process.pid, "SIGKILL");
      },
    };
  };
  await once.pay(payment(prefix + "-kill"));
  throw Error("Worker survived");
}
async function balance() {
  const key = xdr.LedgerKey.account(
    new xdr.LedgerKeyAccount({
      accountId: Keypair.fromPublicKey(recipient).xdrAccountId(),
    }),
  );
  const r = await server.getLedgerEntries(key);
  const val = r.entries[0].val;
  assert.equal(val.type, "account");
  return BigInt(val.account.balance.toString());
}
const reports: unknown[] = [];
function record(
  title: string,
  check: string,
  rows: Awaited<ReturnType<Once["pay"]>>[],
) {
  for (const row of rows) {
    assert.equal(row.state, "settled");
    assert.equal(row.status, "SUCCESS");
    assert.match(row.hash, /^[0-9a-f]{64}$/);
  }
  reports.push({ title, check, rows });
  console.log(
    "✓",
    title,
    check,
    rows.map((x) => x.hash),
  );
  writeFileSync(
    "results.json",
    JSON.stringify(
      { prefix, contract: chain.contract, recipient, reports },
      (_, v) => (typeof v === "bigint" ? String(v) : v),
      2,
    ),
  );
}
rmSync("results.json", { force: true });
await once.recover();
const before = await balance();
let sent = 0;
chain.prepare = async (i, c) => {
  const a = await original(i, c);
  return {
    ...a,
    submit: async () => {
      await a.submit();
      sent++;
      throw Error("Injected response loss");
    },
  };
};
const lost = await once.pay(payment(prefix + "-loss"));
assert.equal(sent, 1);
record("Lost response", "Recovered from one broadcast", [lost]);
chain.prepare = original;
const i = payment(prefix + "-repeat");
const first = await once.pay(i);
for (let n = 0; n < 8; n++) assert.equal((await once.pay(i)).hash, first.hash);
const fresh = new Once(chain, channels, ":memory:");
const replay = await fresh.pay(i);
fresh.close();
assert.notEqual(first.hash, replay.hash);
assert.equal(first.state, "settled");
assert.equal(replay.state, "settled");
assert.deepEqual(first.receipt, replay.receipt);
assert.equal((await balance()) - before, 20000n);
record("Ten attempts", "Two independent transactions, one transfer", [
  first,
  replay,
]);
const child = spawnSync(process.execPath, ["lab/run.ts", prefix], {
  stdio: "inherit",
  timeout: 120000,
});
assert.ifError(child.error);
assert.equal(child.signal, "SIGKILL");
const recovered = await once.recover();
assert.equal(recovered.length, 1);
record("Worker killed", "Recovered from SQLite after SIGKILL", recovered);
const batch = await Promise.all(
  [1, 2, 3, 4].map((n) => once.pay(payment(prefix + "-batch-" + n))),
);
assert.equal(new Set(batch.map((a) => a.channel)).size, 2);
assert.equal(new Set(batch.map((a) => a.channel + a.sequence)).size, 4);
record(
  "Concurrent payments",
  "Four distinct channel and sequence pairs",
  batch,
);
let failures = 0;
chain.backup = server;
const primary = Object.create(server);
primary.getTransaction = async () => {
  failures++;
  throw Error("Injected RPC outage");
};
chain.server = primary;
const backup = await once.pay(payment(prefix + "-backup"));
assert.ok(failures);
assert.equal((await balance()) - before, 80000n);
record(
  "RPC outage",
  "Injected failure, live fallback and total balance verified",
  [backup],
);
once.close();
