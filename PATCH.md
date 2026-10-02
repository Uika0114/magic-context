# Private Pi compatibility patches

This is the implementation-difference authority for the private Pi line, not an installed-runtime or release receipt. Purpose and retirement policy are in [FORK.md](FORK.md); candidate usage/build constraints are in [packages/pi-plugin/README.md](packages/pi-plugin/README.md).

## Candidate identity and boundaries

- Upstream input: `0.44.3`, commit `8aa0c7bf0c6c831f9e9719e1e224a2bd0034a72f`. Approved private behavior input: `fc3da3f8b181e5b62290c475ec0edeb9d6b6da05`.
- Private package: `@uika0114/pi-magic-context@0.44.3-uika.1`, `private: true`. Exact host peer/development baseline: Pi `0.99.1`; G1 source validation also uses the fixed C1 SDK `0.99.1+uika.2` (source `b7c264c69ed827303e8a7171b41584c55e689eed`).
- No new host adapter, migration, model defaults, background retry scheduler, Web coordinator, private SDK import, or live deployment. OpenCode/OMP/Rust/Hermes and real-provider/reload acceptance are not claimed.
- Shared core remains in `packages/plugin`; the Pi adapter builds from that source. A byte-substituted development capsule is not a normal private installation or production-audit proof. Old SDK aliases are development compatibility fixtures, not candidate runtime dependencies.

## Net behavior differences

| ID | Retained behavior and implementation | Regression / retirement criterion |
| --- | --- | --- |
| MC-01 | Private Pi metadata, precise host/development and direct dependency inputs. Eight version-scoped Bun rules pin only `.99.1`, preserving `.86`/`.87` aliases. `scripts/check-bun.mjs` requires pinned Bun `1.4.2`/v3 lock. Pi `scripts/clean-dist.mjs` selectively removes generated entry/chunk JS relative to its own module; only explicit `--all` removes all outputs. | `private-package-metadata.test.ts`, `sdk-lock-contract.test.ts`, `typebox-bundling.test.ts`, `scripts/clean-dist.test.mjs`. Retire platform helper only when upstream cleanup has the same asset/foreign-cwd boundary. |
| MC-02 | `packages/pi-plugin/src/subagent-runner.ts`: physical host manifests from public `createRequire().resolve.paths()` in host order, then plugin fallback; realpath/declared-bin containment retained. Does not require a metadata subpath export or invent a launcher. Direct-host and OMP paths remain. | `subagent-runner.test.ts`, plus independent Node resolver evidence against actual C1 bundle CLI. Retire when upstream embedded-host resolution covers metadata exports and host proximity. |
| MC-03 | Same runner: terminal `error`/`aborted`/`length` precede empty-text and valid tool-only Dreamer success. Preserve actual provider error and genuine empty-answer classification. | Terminal/healthy controls in `subagent-runner.test.ts`. Retire on equivalent upstream terminal precedence. |
| MC-04 | `commands/ctx-wrapup.ts` and `index.ts`: propagate fresh boot/runtime historian two-pass settings to every manual wrapup chunk, respecting `false` and absent settings. | `ctx-wrapup.test.ts`, `index-wrapup-two-pass.test.ts`; retire when upstream manual wiring is equivalent. |
| MC-05 | `storage-ops.ts` exports current-harness, non-consuming pending-op Session ID enumeration; `index.ts` restores existing materialization signals at factory initialization. Native marker recovery remains separate. This does not open/run every session. | `storage-ops.test.ts`, `startup-rehydration-signals.test.ts`, `startup-rehydration-context.test.ts`; retire when markerless restart signals are equivalently restored. |
| MC-06 | `pi-historian-runner.ts`: persisted automatic cooldown, explicit manual bypass and normal fallback/retry preserved; real error text `model_cooldown` excludes rapid retry. `context-handler.ts`: per-session recovery intent survives temporary gates and is consumed only after lease/state recheck and actual runner invocation, including synchronous throw. No global failure reset. | `historian-cooldown.test.ts`, `historian-reported-cooldown.test.ts`, `historian-recovery-gates.test.ts`, existing runner/context tests. Retire only when both persistent cooldown and recovery-admission boundaries are covered. |
| MC-07 | Shared `read-session-formatting.ts`: encode full text in at most 4096 UTF-16-unit chunks without splitting valid surrogate pairs; special-token allowance, lazy tokenizer and latched fallback retained. Short inputs remain one call; long estimates may differ from whole-string BPE. Not a whole-call time guarantee. | `estimate-tokens.test.ts`; retire on equivalent bounded-input upstream tokenizer. |
| MC-08 | Shared `redaction.ts`: remove repeated suffix scans and internal punctuation retry points while preserving secret-key classification, scalar diagnostics and nested-secret scanning. No new provider-error phrase list. | `redaction.test.ts`, equivalence/performance evidence; retire on equivalent output-preserving upstream scans. |
| MC-09 | Shared `pi-maintenance.ts` and Pi `maintenance.ts`: opt-in process-local ledger / non-mutating public API facade. Reservations span accepted hook/tool/command, recomp, embedding, message indexing, startup, timer, Dreamer, Historian and detached post-publish embedding lifetimes. New paused roots are rejected; accepted continuations finish and remain counted through cleanup. | `maintenance.test.ts`, shared ledger/index/timer tests, Pi runner/Dreamer/Historian/startup wiring tests. Retire when upstream covers reservation and public-event boundaries. This is not the unshipped Web orchestration protocol. |

## Maintenance public boundary

Pi participants respond on `pi.events` event `pi-web:maintenance:v1` only after an RPC `session_start`; no controller means normal operation. Requests carry `version: 1`, `action: probe|pause|resume|seal`, an owner ID matching `[A-Za-z0-9_-]{8,128}`, finite `expiresAt` and a `report` callback. The reporter returns participant/instance identity, paused/blocker state and `closed` derived from scalar retirement and idle state. A pause lease is at most 60 seconds; another owner cannot alter it. Busy work prevents seal; a successful seal is sticky for that process. Imports start no timer or service. The responder never shares mutable state or a database with Web.

The facade preserves callback receiver/arguments, synchronous values/errors, registration return values and `on()` unsubscribe. Promise settlement values/errors and await lifetime are retained; original Promise identity, subclasses/custom fields or arbitrary thenable identity are not guaranteed. The singleton survives module reload so old accepted work cannot disappear from counters. This does not prove actual reload or old-runtime shutdown behavior.

## Adopted upstream / omitted historical code

- Pi usage accounting and native compaction-marker recovery use upstream implementations; do not duplicate the old local accounting or marker algorithm. Existing multi-AgentSession/RPC behavior remains upstream.
- `/ctx-session-upgrade` and its old `upgrade_reminder` were retired upstream; do not restore that migration flow to preserve a dead maintenance entry.
- Shared redaction/tokenization fixes apply beyond Pi. Shared affected-scope checks are required; this private Pi delivery does not claim all harnesses were accepted.

## Source-check and delivery evidence boundary

G1 source evidence: complete Pi suite against the pinned public developer graph and controlled C1 payload, affected shared-core regressions, strict type checks, and local implementation reviews. Canonical-LF lint validation copies preserve complete file sets and differ from source only by CRLF→LF; original Git blobs and raw lint failures remain unchanged. No rules or assertions are disabled to obtain green. Keep raw/canonical results separate, and use the pinned Bun for nested script calls as well as the outer command.

Source execution/evidence owner: `D:\Pi\Extensions\magic-context\docs\execution\G1-Pi-0.99.1候选.md` and its linked `docs/research` records. Clean source commit, archive rebuild, real tarball, normal npm C1 assembly/SDK identity, native install constraints, production audit and final artifact review are separate, still-required gates. Upstream-purpose text and unrelated published releases remain unchanged.