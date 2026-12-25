import { Keypair, rpc } from "@stellar/stellar-sdk";
import { writeFileSync, existsSync } from "node:fs";
const path = ".demo-keys";
if (!existsSync(path))
  writeFileSync(
    path,
    Array.from({ length: 4 }, () => Keypair.random().secret()).join("\n"),
    { mode: 0o600, flag: "wx" },
  );
const { keys, server } = await import("./wallet.ts");
for (const k of keys) {
  try {
    await server.getAccount(k.publicKey());
    continue;
  } catch {}
  const r = await fetch("https://friendbot.stellar.org/?addr=" + k.publicKey());
  console.log(k.publicKey(), r.status, (await r.text()).slice(0, 130));
}
console.log(await server.getHealth());
