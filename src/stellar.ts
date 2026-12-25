import {
  Address,
  Networks,
  Operation,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  Transaction,
  Contract,
} from "@stellar/stellar-sdk";
import { createHash } from "node:crypto";
import type { Intent, Receipt, Transport } from "./recovery.ts";
export type Signer = (tx: Transaction, signers: string[]) => Promise<void>;
export class Stellar implements Transport {
  server: rpc.Server;
  payer: string;
  contract: string;
  sign: Signer;
  constructor(
    server: rpc.Server,
    payer: string,
    contract: string,
    sign: Signer,
  ) {
    this.server = server;
    this.payer = payer;
    this.contract = contract;
    this.sign = sign;
  }
  args(i: Intent) {
    return [
      new Address(this.payer).toScVal(),
      nativeToScVal(createHash("sha256").update(i.reference).digest()),
    ];
  }
  async builder(source: string) {
    return new TransactionBuilder(await this.server.getAccount(source), {
      networkPassphrase: Networks.TESTNET,
      fee: "10000",
    }).setTimeout(120);
  }
  async receipt(i: Intent): Promise<Receipt | null> {
    const op = new Contract(this.contract).call("receipt", ...this.args(i));
    const tx = (await this.builder(this.payer)).addOperation(op).build();
    const sim = await this.server.simulateTransaction(tx);
    if (!rpc.Api.isSimulationSuccess(sim) || !sim.result)
      throw Error("Receipt lookup unavailable");
    return scValToNative(sim.result.retval) ?? null;
  }
  backup?: rpc.Server;
  async poll(hash: string) {
    try {
      return (await this.server.getTransaction(hash)).status;
    } catch (e) {
      if (!this.backup) throw e;
      return (await this.backup.getTransaction(hash)).status;
    }
  }
  async prepare(i: Intent, channel: string) {
    const op = Operation.invokeContractFunction({
      source: this.payer,
      contract: this.contract,
      function: "pay",
      args: [
        ...this.args(i),
        new Address(i.recipient).toScVal(),
        new Address(i.asset).toScVal(),
        nativeToScVal(i.amount, { type: "i128" }),
      ],
    });
    const tx = await this.server.prepareTransaction(
      (await this.builder(channel)).addOperation(op).build(),
    );
    await this.sign(tx, [...new Set([channel, this.payer])]);
    const hash = Buffer.from(tx.hash()).toString("hex");
    return {
      hash,
      channel,
      sequence: tx.sequence,
      submit: async () => {
        const response = await this.server.sendTransaction(tx);
        if (
          response.status === "ERROR" ||
          response.status === "TRY_AGAIN_LATER"
        )
          throw Error(
            "Submission " +
              response.status +
              " " +
              response.errorResult?.toXDR("base64"),
          );
      },
    };
  }
}
