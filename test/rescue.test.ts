import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
// @ts-expect-error Node executes this standalone JS module directly
import { check } from "../rescue/check.mjs";
import proof from "../testnet-replay-2026-12-20.json" with { type: "json" };
const csv = readFileSync("rescue/payroll.csv", "utf8");
const receipt = { ...proof.receipt, amount: 10000n };
test("separate references, shared salary lookup, exact details", async () => {
  const refs: string[] = [];
  const rows = await check(csv, ({ reference }: { reference: string }) => {
    refs.push(reference);
    return reference === proof.reference ? receipt : null;
  });
  assert.deepEqual(refs, [proof.reference, "bonus-2796643c"]);
  assert.deepEqual(
    rows.map((r: { status: string }) => r.status),
    ["Paid", "Unresolved", "Conflict"],
  );
});
test("wrong token or destination conflicts", async () => {
  for (const patch of [{ asset: proof.contract }, { recipient: proof.payer }])
    assert.equal(
      (await check(csv, () => ({ ...receipt, ...patch })))[0].status,
      "Conflict",
    );
});
test("missing, malformed and unavailable receipts remain unresolved", async () => {
  for (const fn of [
    () => null,
    () => ({}),
    () => {
      throw Error("offline");
    },
  ])
    assert.equal((await check(csv, fn))[0].status, "Unresolved");
});
test("invalid rows never trigger a query", async () => {
  let calls = 0;
  for (const value of ["0", "-1", "1e4", "01", String(2n ** 127n), ""]) {
    const row = csv
      .split("\n")
      .slice(0, 2)
      .join("\n")
      .replace(",10000", "," + value);
    assert.equal((await check(row, () => calls++))[0].status, "Unresolved");
  }
  assert.equal(calls, 0);
});
