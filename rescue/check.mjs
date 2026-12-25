import { StrKey } from "@stellar/stellar-sdk";
export async function check(csv, read) {
  const [header, ...rows] = csv
    .replace(/\r\n/g, "\n")
    .replace(/\n$/, "")
    .split("\n");
  if (
    header !== "item,reference,recipient,asset,stroops" ||
    !rows.length ||
    rows.length > 10
  )
    return [{ status: "Unresolved", reason: "Invalid header or row count" }];
  const cache = new Map();
  return Promise.all(
    rows.map(async (row) => {
      const parts = row.split(","),
        [item, reference, recipient, asset, stroops] = parts;
      const result = {
        item,
        reference,
        recipient,
        asset,
        stroops,
        status: "Unresolved",
      };
      if (
        parts.length !== 5 ||
        !item ||
        !/^[-A-Za-z0-9_.:]{1,96}$/.test(reference) ||
        !StrKey.isValidEd25519PublicKey(recipient) ||
        !StrKey.isValidContract(asset) ||
        !/^[1-9]\d{0,38}$/.test(stroops) ||
        BigInt(stroops) >= 2n ** 127n
      )
        return { ...result, reason: "Invalid CSV row" };
      const amount = BigInt(stroops);
      try {
        if (!cache.has(reference))
          cache.set(
            reference,
            Promise.resolve().then(() =>
              read({ reference, recipient, asset, amount }),
            ),
          );
        const r = await cache.get(reference);
        if (!r) return { ...result, reason: "No visible receipt" };
        if (
          !StrKey.isValidEd25519PublicKey(r.recipient) ||
          !StrKey.isValidContract(r.asset) ||
          typeof r.amount !== "bigint" ||
          r.amount <= 0n ||
          !Number.isSafeInteger(r.ledger) ||
          r.ledger <= 0
        )
          throw Error();
        const differences = ["recipient", "asset", "amount"].filter(
          (k) => r[k] !== { recipient, asset, amount }[k],
        );
        return {
          ...result,
          receipt: { ...r, amount: String(r.amount) },
          status: differences.length ? "Conflict" : "Paid",
          reason: differences.length
            ? "Mismatch · " + differences.join(", ")
            : "All fields match",
        };
      } catch {
        return { ...result, reason: "Receipt unavailable" };
      }
    }),
  );
}
