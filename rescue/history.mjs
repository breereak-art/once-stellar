import { rpc } from "@stellar/stellar-sdk";
import proof from "../testnet-replay-2026-12-20.json" with { type: "json" };
const rpcServer = new rpc.Server("https://soroban-testnet.stellar.org");
const health = await rpcServer.getHealth();
const results = [];
for (const { hash, ledger } of [proof.firstTx, proof.replayTx]) {
  const { status } = await rpcServer.getTransaction(hash);
  results.push({
    hash,
    ledger,
    status,
    withinWindow:
      ledger >= health.oldestLedger && ledger <= health.latestLedger,
  });
}
console.log(
  JSON.stringify({ checkedAt: new Date(), health, results }, null, 2),
);
