import { keys, server } from "./wallet.ts";
import { Asset, Networks } from "@stellar/stellar-sdk";
import { Stellar } from "../src/stellar.ts";
import deployment from "../deployment.json" with { type: "json" };
export const [payer, recipient, ...channels] = keys.map((k) => k.publicKey());
export const asset = Asset.native().contractId(Networks.TESTNET);
export const payment = (reference: string) => ({
  reference,
  asset,
  recipient,
  amount: 10000n,
});
export const chain = new Stellar(
  server,
  payer,
  deployment.contract,
  async (tx, ids) => {
    tx.sign(...ids.map((id) => keys.find((k) => k.publicKey() === id)!));
  },
);
