import { keys, server } from "./wallet.ts";
import {
  Operation,
  TransactionBuilder,
  Networks,
  Address,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
const [key] = keys;
async function send(op: xdr.Operation) {
  const a = await server.getAccount(key.publicKey());
  const tx = await server.prepareTransaction(
    new TransactionBuilder(a, {
      fee: "10000",
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(op)
      .setTimeout(180)
      .build(),
  );
  tx.sign(key);
  const r = await server.sendTransaction(tx);
  console.log(r.status, r.hash);
  if (r.status === "ERROR") throw Error(r.errorResult?.toXDR("base64"));
  for (let i = 0; i < 40; i++) {
    await wait(1500);
    const result = await server.getTransaction(r.hash);
    if (result.status === "SUCCESS")
      return { hash: r.hash, value: scValToNative(result.returnValue!) };
    if (result.status === "FAILED")
      throw Error(result.resultXdr.toXDR("base64"));
  }
  throw Error("Check transaction before retrying");
}
const upload = await send(
  Operation.uploadContractWasm({
    wasm: readFileSync("contract/target/wasm32v1-none/release/once.wasm"),
  }),
);
const create = await send(
  Operation.createCustomContract({
    address: new Address(key.publicKey()),
    wasmHash: upload.value,
  }),
);
console.log(create);
writeFileSync(
  "deployment.json",
  JSON.stringify(
    {
      network: "testnet",
      contract: create.value,
      upload: upload.hash,
      create: create.hash,
      wasm: Buffer.from(upload.value).toString("hex"),
    },
    null,
    2,
  ),
);
