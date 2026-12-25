import { Keypair, rpc } from "@stellar/stellar-sdk";
import { readFileSync } from "node:fs";
export const keys = readFileSync(".demo-keys", "utf8")
  .trim()
  .split("\n")
  .map((s) => Keypair.fromSecret(s));
export const server = new rpc.Server("https://soroban-testnet.stellar.org");
