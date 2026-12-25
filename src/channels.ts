export class Channels {
  free: string[];
  waiting: ((c: string) => void)[] = [];
  constructor(list: string[]) {
    if (!list.length || new Set(list).size !== list.length)
      throw Error("Supply unique channels");
    this.free = [...list];
  }
  async use<T>(fn: (c: string) => Promise<T>) {
    const channel =
      this.free.shift() ??
      (await new Promise<string>((r) => this.waiting.push(r)));
    try {
      return await fn(channel);
    } finally {
      const next = this.waiting.shift();
      if (next) next(channel);
      else this.free.push(channel);
    }
  }
}
