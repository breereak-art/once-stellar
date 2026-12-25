import { Channels } from "./channels.ts";
import {
  Journal,
  reconcile,
  type Transport,
  type Intent,
  type Attempt,
} from "./recovery.ts";
import { setTimeout as wait } from "node:timers/promises";
export { Stellar } from "./stellar.ts";
export type { Intent, Transport, Receipt } from "./recovery.ts";

export class Once {
  pool: Channels;
  journal: Journal;
  t: Transport;
  scope: string;
  constructor(
    t: Transport & { payer: string; contract: string },
    channels: string[],
    file: string,
  ) {
    this.scope = JSON.stringify(["testnet", t.contract, t.payer]);
    this.pool = new Channels(channels);
    this.t = t;
    this.journal = new Journal(file);
  }
  async pay(input: Intent) {
    const i = { ...input };
    if (
      !i.reference.trim() ||
      i.reference !== i.reference.trim() ||
      i.amount <= 0n ||
      typeof i.amount !== "bigint"
    )
      throw Error("Invalid reference or amount");
    const id = JSON.stringify([this.scope, i.reference]);
    const row = this.journal.begin(id, i);
    if (row.hash) return this.resume(i, row);
    return this.pool.use(async (channel) => {
      const latest = this.journal.begin(id, i);
      if (latest.hash) return this.resume(i, latest);
      if (
        this.journal.db
          .prepare("SELECT 1 FROM jobs WHERE channel=? AND state='unknown'")
          .get(channel)
      )
        throw Error("Channel pending recovery");
      const a = await this.t.prepare(i, channel);
      if (!this.journal.reserve(id, a))
        return this.resume(i, this.journal.begin(id, i));
      try {
        await a.submit();
      } catch (error) {
        console.warn(
          "Checking uncertain submission",
          a.hash,
          (error as Error).message,
        );
      }
      return this.resume(i, { hash: a.hash, channel, sequence: a.sequence });
    });
  }
  async resume(i: Intent, row: Record<string, unknown>) {
    const a: Attempt = {
      hash: String(row.hash),
      channel: String(row.channel),
      sequence: String(row.sequence),
    };
    if (row.state === "failed") throw Error("Previously failed: " + a.hash);
    for (let n = 0; n < 12; n++) {
      const result = await reconcile(this.t, this.journal, i, a);
      if (result.state === "settled" || n === 11) return result;
      await wait(1200);
    }
    throw Error("Unreachable");
  }
  async recover() {
    const results = [];
    for (const row of this.journal.pending()) {
      const [scope, reference] = JSON.parse(String(row.id));
      if (scope !== this.scope) continue;
      const [asset, recipient, amount] = JSON.parse(String(row.details));
      results.push(
        await this.pay({ reference, asset, recipient, amount: BigInt(amount) }),
      );
    }
    return results;
  }
  close() {
    this.journal.close();
  }
}
