# ONCE Payroll Rescue · Bree

**Which payroll rows settled after the worker disappeared?** [Judge pitch](PITCH.md) · [Original replay evidence](testnet-replay-2026-12-20.json) · [Read-only capture](rescue/recorded.json)

Use the current source tree with Node 24.12+ and npm. The [original release](ONCE_Bree_Release.zip) preserves the earlier Chaos Lab.

```sh
npm ci
npm test
npm run build
npm run rescue
```

Open [Payroll Rescue](http://127.0.0.1:4173). No setup, wallet or funding required. Start with [the synthetic CSV](rescue/payroll.csv), choose **Simulate interruption**, then **Inspect live receipts**. The crash is simulated. Each live inspection starts a new Node process without a journal or hash. Expand each reference to inspect the full fields. Save JSON for the read log and before/after native balance in stroops for the fixed fixture recipient. Concurrent activity could change that balance.

| Row | Expected with the December fixture | Decision |
|---|---|---|
| Salary | Paid | Receipt matches amount, recipient and token |
| Bonus | Unresolved | Same amount and recipient, separate reference. Investigate |
| Salary edit | Conflict | Same reference with 12,500 instead of 10,000 stroops. Stop |

The salary label reuses the December 20 proof reference. These are synthetic scenarios. Use only synthetic data. The editor accepts 1–10 simple unquoted rows with the supplied header, exact ASCII references of 1–96 letters, digits or `-_.:`, G accounts, C token addresses and positive integer i128 stroops. Apply edits before inspecting. The payer and contract are pinned in [scope](rescue/scope.json). The worker uses Stellar.receipt with only account lookup and unsigned simulation exposed to it. There is no signing key or broadcast route.

**Unresolved never proves unpaid.** Invalid data, missing or archived state, expired deployments, testnet resets and unavailable RPC can prevent confirmation. Choose **Recorded run** for the dated December 25 fallback with the original CSV. The separate [history check](rescue/history.json) runs with `node --use-env-proxy rescue/history.mjs`. Compare the original ledger with getHealth.oldestLedger before interpreting NOT_FOUND. A transaction outside retention may disappear from RPC history independently of a receipt. Never retry based on absence alone.

## Original SDK and Chaos Lab

A payout times out. Did it fail, or did it go through and lose the response? ONCE lets an app retry the same payout reference without a second settlement through the same contract. [SDK issue #1599](https://github.com/stellar/js-stellar-sdk/issues/1599) describes the related need for sequence-safe submission and channel account pooling.

**ONCE gives Stellar developers at-most-once settlement per payer and business reference through one Soroban contract, with crash recovery and application-controlled signing.**

*Payments can fail. They shouldn't happen twice.*

## Recorded testnet proof: 10 attempts, one transfer

On December 20, 2026, one initial call and eight local journal lookups were followed by an independently signed replay from a fresh journal. Both on-chain calls succeeded. The first call transferred **0.001 test XLM**. The replay emitted **no transfer** and increased the recipient balance by **zero**.

[Balance readings, receipt, and raw transfer events](testnet-replay-2026-12-20.json) · [First call](https://stellar.expert/explorer/testnet/tx/c49459eaa4defb405c19bee6f627de58ad8b390b580db6105e9e80d72f9e9c83) · [Replay](https://stellar.expert/explorer/testnet/tx/3b247451a63e1b2484d40866ff094e3395a5d5fc0a8917f0656d63f5690b06ae)

After setup, run `node lab/replay-proof.ts` to reproduce the result with disposable testnet accounts. The checked-in evidence is a saved run.

## How to run the Chaos Lab

Use Node.js 24.12+ with npm on Linux, macOS or WSL. Run from this directory. No Rust build or existing wallet is needed for the deployed demo.

```sh
npm ci
npm test
npm run build
npm run setup
npm run lab
```

Open [the local lab](http://127.0.0.1:4173) and choose **Run all five**. The initial view shows a saved run. Expand each passing check for transaction links and receipt ledgers. Alternatively run `npm run chaos` in the terminal. Allow several minutes for RPC calls. Run only one lab at a time with these accounts. Do not use real keys.

Setup creates four disposable local keypairs in .demo-keys and funds them with Friendbot. Only their public addresses go to Friendbot. If funding is rate limited, rerun setup later. The testnet demo uses the native XLM asset contract and two dedicated channel accounts. The payer authorizes the operation and the channel supplies the transaction sequence and fee. Keep .demo-keys and the SQLite files out of version control.

No network? Open ONCE-Chaos-Lab.html for the saved evidence. To export a fresh completed run use `npm run report -- results.json`. The saved dashboard reads the included evidence, it does not re-query the network.

## Evidence from Stellar testnet

[Contract CAE5B4IXK67ILD3HNAHP5KCEKHWG7CBJZHMJ3FLSHYNB6YWPAJQMSY6K](https://stellar.expert/explorer/testnet/contract/CAE5B4IXK67ILD3HNAHP5KCEKHWG7CBJZHMJ3FLSHYNB6YWPAJQMSY6K) · [Deployment](https://stellar.expert/explorer/testnet/tx/4f78e0c5a9221fb6f37b61e51a7370fc1acce37834d56843da174f08b069d64a) · [Full run](evidence.json)

| Scenario | Assertion |
|---|---|
| Lost response | Throw after one broadcast. Poll the saved hash and verify the contract receipt. |
| Ten attempts | One initial transaction, eight journal lookups and a fresh signed replay from a separate journal. The two successful transactions return the same receipt. Check the recipient balance delta. |
| Process death | Send SIGKILL to a child after broadcast. Reopen its persisted job from the parent and recover it. |
| Concurrency | Submit four payments with two channels. Require four distinct channel and sequence pairs. |
| RPC outage | Inject a primary getTransaction error and query the live fallback. Check final recipient balance increased by exactly 80,000 stroops. |

Transaction links for the [first transfer](https://stellar.expert/explorer/testnet/tx/ecd102fa3e13207356f5690574e04a5f4b1e1db16aaddea1c30368b88aa121eb) and [independent replay](https://stellar.expert/explorer/testnet/tx/4512669f0dd81c11555262dddc05551b5c2a298feedfa7520354b372e2e17c5c) show the distinction between a successful invocation and a new transfer. Nine successful payment calls on-chain produced eight unique settlements. Each payment was 0.001 test XLM. Fees are separate. Public testnet history may expire or reset.

## Integrate

See [lab/client.ts](lab/client.ts) for a complete testnet signer example. After building, use the exports from dist/index.js. The package is local and unpublished.

```ts
import { Once } from "./src/index.ts"
import { chain, channels, payment } from "./lab/client.ts"

const once = new Once(chain, channels, "./my-journal.sqlite")
try {
  const pending = await once.recover()
  console.log(pending)
  const result = await once.pay(payment("INV-2026-115"))
  console.log(result.state, result.hash)
} finally {
  once.close()
}
```

Use a stable reference for each obligation. Amounts are positive bigint base units. The SDK passes the prepared transaction and required public keys to your signing callback. Validate the transaction in your signer. Only the local demo reads disposable secrets.

## Contract invariant

[contract/src/lib.rs](contract/src/lib.rs) requires payer authorization. The persistent storage key is **(payer address, SHA-256 of exact UTF-8 reference)**. The contract accepts the 32-byte digest. The SDK rejects empty references and surrounding whitespace. Different case, encodings or contract deployments create different keys. Avoid personal data and guessable references. Hashing alone does not guarantee privacy.

- First call writes a receipt and transfers tokens atomically. Failed transfers roll back the write.
- Identical repeats return the original receipt and ledger without another transfer. Network fees can still apply.
- Changing recipient, asset or amount under the same key returns Conflict (1). A nonpositive amount or self-payment returns Invalid (2).
- The guarantee covers calls routed through the same contract using a trusted token. It cannot prevent direct payments or a caller choosing a different reference.

## Recovery boundaries

[src/recovery.ts](src/recovery.ts) uses SQLite WAL with synchronous FULL. The journal stores the logical key, intent, channel, sequence and hash before broadcast. A conditional update elects one submitter. [src/channels.ts](src/channels.ts) leases a channel to one task at a time within a process. The channel sequence is fetched fresh on each build.

A ready job has no broadcast and can be supplied again. Unknown jobs poll first. A missing hash stays unknown after the polling budget. A confirmed transaction is checked against the payer and reference receipt. A matching receipt establishes settlement, while the transaction status describes this individual attempt. A failed transaction without a receipt requires review. RPC errors can propagate. Rerun recover after connectivity returns. Never generate a new reference to clear a timeout.

**Prototype limits.** Use one worker process per channel pool and dedicated channels. There is no distributed lease or automatic bad-sequence rebuild. If the process dies after journaling and before broadcasting, or RPC history expires, an unresolved hash can quarantine a channel indefinitely. There is no automatic resubmission or operator resolution UI. The fallback covers transaction polling only. Testnet only, unaudited. Review signing, asset policy, storage retention, reconciliation and operational controls before any production use.

## Build the contract

With a current stable Rust toolchain and rustup installed, run from the project root.

```sh
rustup target add wasm32v1-none
cargo test --locked --manifest-path contract/Cargo.toml
cargo build --locked --manifest-path contract/Cargo.toml --release --target wasm32v1-none
```

After setup, optional `npm run deploy` uploads the built WASM and writes a **new** testnet contract identity to deployment.json. This starts a separate uniqueness scope. The saved evidence remains tied to the original deployment.

## Legacy Chaos Lab pitch

Open issue #1599. Show an invoice marked uncertain after a lost response. Run the lab, expand Ten attempts and compare the receipt ledgers. Show the killed worker's recovered hash. Close with the independently checked balance. A developer can adopt the SDK and contract without deploying an entire bulk disbursement platform.

MIT licensed. No affiliation with Stellar Development Foundation.
