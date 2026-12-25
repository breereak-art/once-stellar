import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { Address, Keypair, scValToNative, StrKey, xdr } from "@stellar/stellar-sdk";
import { Once } from "../src/index.ts";
import { asset, chain, channels, payer, payment, recipient } from "./client.ts";
import { server } from "./wallet.ts";
const key = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({
  accountId: Keypair.fromPublicKey(recipient).xdrAccountId(),
}));
async function balance() {
  const r = await server.getLedgerEntries(key);
  const e = r.entries[0].val;
  assert.equal(e.type, "account");
  return BigInt(e.account.balance.toString());
}
async function events(hash: string) {
  const t = await server.getTransaction(hash);
  if (t.status !== "SUCCESS") throw Error("Transaction not confirmed: " + t.status);
  assert(t.events && Array.isArray(t.events.contractEventsXdr), "RPC did not expose contract events");
  const all = t.events.contractEventsXdr.flat();
  const transfers = all.flatMap(e => {
    if (!e.contractId || StrKey.encodeContract(e.contractId.toBytes()) !== asset) return [];
    const body = e.body.v0;
    const topics = body.topics.map(v => scValToNative(v));
    if (topics[0] !== "transfer" || !topics.includes(recipient)) return [];
    const value = scValToNative(body.data);
    const amount = typeof value === "object" && value !== null ? value.amount : value;
    return [{contract: asset, topics, amount: String(amount)}];
  });
  return {hash, ledger:t.ledger, createdAt:t.createdAt, status:t.status, transfers,
    contractEventsXdr:all.map(e=>e.toXdr("base64"))};
}
const reference = "judge-proof-" + randomUUID();
const intent = payment(reference);
const firstJournal = new Once(chain, channels, ":memory:");
const freshJournal = new Once(chain, channels, ":memory:");
try {
  assert.equal(new Address(asset).toString(), asset);
  assert.equal(await chain.receipt(intent), null, "Reference should be new");
  const before = await balance();
  const first = await firstJournal.pay(intent);
  assert.equal(first.state, "settled");
  assert.equal(first.status, "SUCCESS");
  const afterFirst = await balance();
  let journalLookups = 0;
  for (let n = 0; n < 8; n++) {
    const response = await firstJournal.pay(intent);
    assert.equal(response.hash, first.hash);
    assert.equal(response.state, "settled");
    assert.deepEqual(response.receipt, first.receipt);
    journalLookups++;
  }
  const replay = await freshJournal.pay(intent);
  assert.equal(replay.state, "settled");
  assert.equal(replay.status, "SUCCESS");
  assert.notEqual(replay.hash, first.hash);
  assert.deepEqual(replay.receipt, first.receipt);
  const afterReplay = await balance();
  const [firstTx,replayTx] = await Promise.all([events(first.hash),events(replay.hash)]);
  const proof = {network:"Stellar Testnet",capturedAt:new Date().toISOString(),contract:chain.contract,
    asset, payer, recipient, reference, amountStroops:String(intent.amount),
    attempts:10, journalLookups, successfulTransactions:2, balancesStroops:{
      before:String(before),afterFirst:String(afterFirst),afterReplay:String(afterReplay),
      firstDelta:String(afterFirst-before),replayDelta:String(afterReplay-afterFirst)
    }, firstTx,replayTx,receipt:first.receipt};
  writeFileSync("ONCE_Testnet_Replay_Proof.json", JSON.stringify(proof,(_,v)=>typeof v==="bigint"?String(v):v,2)+"\n");
  assert.equal(afterFirst-before,intent.amount);
  assert.equal(afterReplay-afterFirst,0n);
  assert.equal(firstTx.transfers.length,1);
  assert.equal(firstTx.transfers[0].amount,String(intent.amount));
  assert.equal(replayTx.transfers.length,0);
  console.log("PASS: 10 attempts, 2 successful calls, 1 transfer; first delta +10000, replay delta 0 stroops.");
} finally {
  firstJournal.close();
  freshJournal.close();
}
