import { DatabaseSync } from "node:sqlite";
export type Intent = {
  reference: string;
  recipient: string;
  amount: bigint;
  asset: string;
};
export type Attempt = { hash: string; channel: string; sequence: string };
export type Receipt = {
  ledger: number;
  recipient: string;
  amount: bigint;
  asset: string;
};
export interface Transport {
  prepare(
    i: Intent,
    channel: string,
  ): Promise<Attempt & { submit: () => Promise<void> }>;
  poll(hash: string): Promise<"SUCCESS" | "FAILED" | "NOT_FOUND">;
  receipt(i: Intent): Promise<Receipt | null>;
}
export class Journal {
  db: DatabaseSync;
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db
      .exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, details TEXT NOT NULL, hash TEXT UNIQUE, channel TEXT, sequence TEXT, state TEXT NOT NULL);`);
  }
  begin(id: string, i: Intent) {
    const details = JSON.stringify([i.asset, i.recipient, i.amount.toString()]);
    this.db
      .prepare(
        "INSERT OR IGNORE INTO jobs(id,details,state) VALUES(?,?,'ready')",
      )
      .run(id, details);
    const row = this.db.prepare("SELECT * FROM jobs WHERE id=?").get(id)!;
    if (row.details !== details)
      throw Error("Reference conflicts with stored payment");
    return row;
  }
  reserve(id: string, a: Attempt) {
    return (
      this.db
        .prepare(
          "UPDATE jobs SET hash=?,channel=?,sequence=?,state='unknown' WHERE id=? AND state='ready'",
        )
        .run(a.hash, a.channel, a.sequence, id).changes === 1
    );
  }
  finish(hash: string, state: "settled" | "failed") {
    this.db
      .prepare("UPDATE jobs SET state=? WHERE hash=? AND state='unknown'")
      .run(state, hash);
  }
  pending() {
    return this.db
      .prepare("SELECT id,details FROM jobs WHERE state='unknown'")
      .all();
  }
  close() {
    this.db.close();
  }
}
export async function reconcile(
  t: Transport,
  j: Journal,
  i: Intent,
  a: Attempt,
) {
  const status = await t.poll(a.hash);
  if (status === "NOT_FOUND")
    return { ...a, state: "unknown" as const, status };
  const receipt = await t.receipt(i);
  if (receipt) {
    if (
      receipt.recipient !== i.recipient ||
      receipt.asset !== i.asset ||
      receipt.amount !== i.amount
    )
      throw Error("On-chain reference conflict");
    j.finish(a.hash, "settled");
    return { ...a, state: "settled" as const, receipt, status };
  }
  if (status === "FAILED") {
    j.finish(a.hash, "failed");
    throw Error("Transaction failed. Review before retry: " + a.hash);
  }
  return { ...a, state: "unknown" as const, status };
}
