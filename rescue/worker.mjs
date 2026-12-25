import { rpc, xdr, Keypair } from "@stellar/stellar-sdk";
import { Stellar } from "../src/stellar.ts";
import { check } from "./check.mjs";
import scope from "./scope.json" with { type: "json" };
import { readFileSync } from "node:fs";
const server = new rpc.Server("https://soroban-testnet.stellar.org", {
  timeout: 8000,
});
const calls = [];
const reader = new Stellar(
  {
    getAccount(a) {
      calls.push("getAccount");
      return server.getAccount(a);
    },
    simulateTransaction(t) {
      calls.push("simulateTransaction");
      return server.simulateTransaction(t);
    },
  },
  scope.payer,
  scope.contract,
  async () => {
    throw Error("Signing disabled");
  },
);
async function balance() {
  try {
    const key = xdr.LedgerKey.account(
      new xdr.LedgerKeyAccount({
        accountId: Keypair.fromPublicKey(scope.recipient).xdrAccountId(),
      }),
    );
    calls.push("getLedgerEntries");
    const r = await server.getLedgerEntries(key);
    return {
      ledger: r.latestLedger,
      stroops: String(r.entries[0].val.account.balance),
    };
  } catch {
    return null;
  }
}
const csv = readFileSync(0, "utf8");
const before = await balance();
const rows = await check(csv, (i) => reader.receipt(i));
const after = await balance();
const delta =
  before && after
    ? String(BigInt(after.stroops) - BigInt(before.stroops))
    : null;
console.log(
  JSON.stringify({
    network: "Stellar Testnet",
    capturedAt: new Date().toISOString(),
    scope,
    csv,
    rows,
    before,
    after,
    delta,
    calls,
  }),
);
