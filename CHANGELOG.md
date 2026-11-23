# Changelog

Magic Context ships three npm packages from this repo (`@cortexkit/magic-context`, `@cortexkit/opencode-magic-context`, `@cortexkit/pi-magic-context`) and a Tauri dashboard. All three plugin packages share a single version line and ship together. The dashboard tracks its own `dashboard-vX.Y.Z` tag line.

## Source of truth

Full per-release notes live in GitHub Releases — that's the canonical, user-facing changelog:

- **Plugin/CLI releases:** https://github.com/cortexkit/magic-context/releases (filtered to `v0.*` tags)
- **Dashboard releases:** same page, filtered to `dashboard-v0.*` tags

This file exists as a quick navigation map. Working drafts that became those release notes are kept under `.alfonso/release-notes/` for reference.

## Versioning

This project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html). While the public surface is pre-1.0:

- `MINOR` bumps (`0.21.0` → `0.22.0`) carry user-visible feature additions or breaking config migrations.
- `PATCH` bumps (`0.21.6` → `0.21.7`) carry bug fixes and small enhancements that don't change config shape or break existing setups.
- Migrations that change config shape always ship with an in-memory shim so existing configs keep working until you run `doctor` to rewrite them on disk.

## Unreleased

- OMP WebSocket continuations reuse the LKG root bookkeeping projection, avoiding false refusals when only `completedAt` or `contextSnapshot` changes; nested tool arguments remain part of history identity.

The prompt surface is now split cleanly between desk-oriented system guidance and tool/parameter contracts: agents get a shorter orientation with explicit filing, search, pinboard, tray, and stamping triggers, while each tool owns its operational details. Dreamer bulk memory enumeration moved from `ctx_memory(action="list")` to the dreamer-only `ctx_memory_list` tool, which never appears in a primary provider tool list. Because the system prompt and tool schemas change, every existing session pays one prompt-cache rewrite on its first turn after upgrading.

### Private Pi compatibility candidate (not released)

- Candidate `0.44.3-uika.7` adds optional `activityRevision` to the existing process-local maintenance reply. Actual job entry/completion and scheduled work outcomes update the scalar; empty scheduled checks keep the close fence without resetting automatic-idle history. Reuse the original ledger and public event, with no new timer, model request, database or live configuration.
- Pin optional `sharp` to exact `0.35.5` in private candidate `0.44.3-uika.6` to address GHSA-wq5f-xc86-pv6w in the external production graph. Keep the `.5` artifact frozen; no exporter behavior, SVG capability, host SDK or unrelated direct dependency changes.
- Add Pi-only `/ctx-export` for the current session: read a committed Historian snapshot into a reading-only Markdown file and complete JSON summary/run records with stored diagnostics, use latest exact-file session-name metadata, and create a new cwd-local timestamp directory without model calls, database writes, Git configuration changes or Web/Core modifications. New in the private `.5` candidate, not the earlier `.4` artifact; this note does not claim installed-runtime acceptance.
- Resolve an embedded Pi/OMP host from its physical module search paths without requiring an exported `package.json` subpath; retain declared CLI bin containment and the existing direct-host resolution.
- Classify terminal `error`, `aborted`, and `length` before empty-text or tool-only completion. Preserve the provider diagnostic, genuine empty-answer handling, and successful tool-only Dreamer behavior.
- Make the Pi runner's test fixtures portable to Windows while retaining assertions: native path expectations, explicit platform/environment cases, directory-junction canonicalization, and the existing registered temporary-directory cleanup.
- Forward resolved boot and runtime `historian.two_pass` configuration to every manual wrapup chunk, retaining the existing editor and fallback behavior.
- Bound individual synchronous tokenizer inputs to 4,096 UTF-16 code units without truncating source text or splitting surrogate pairs; long-text chunked estimates may differ from whole-string BPE counts.
- Preserve existing redaction classes and scalar diagnostics while removing repeated key-suffix scans and keyed-pattern retries at internal punctuation boundaries.
- Rehydrate markerless pending-operation Session ID signals without opening or running sessions; retain the native-marker path and the existing harness boundary.
- Respect persisted automatic failure cooldown, keep recovery intent across temporary admission gates, and classify `model_cooldown` from real diagnostic text rather than inventing a failure reason. Explicit manual bypass and fallback chains remain.
- Restore process-local opt-in maintenance cooperation through a non-mutating Pi API facade and ledger reservations for accepted recomp, embedding, indexing, startup, timer, Dreamer, Historian, and post-publish embedding work. Pause rejects new roots, not accepted continuations; Promise settlement is preserved, not Promise object identity.
- Identify the private Pi candidate as `@uika0114/pi-magic-context@0.44.3-uika.2`, target exact Pi `1.0.0` peers/dev, pin its direct dependencies to frozen inputs, and keep the upstream optional TypeBox peer/bundling and old-version compatibility fixtures. The previous `.1` candidate remains frozen; the 1.0.0 increment changes no production implementation.
- Use the existing script-relative cross-platform cleaner for generated Pi JS entries/chunks. Only explicit clean removes all outputs; fixture tests preserve assets and foreign working directories. Candidate checks are not OMP, Hermes, provider, migration, live-runtime, or reload validation.
- Pin only the `1.0.0` SDK dependency closure through version-scoped Bun v3 rules; retain the old SDK aliases, and require the exact Bun `1.4.2` in nested commands too. A controlled C1 byte capsule is separate from a normal private dependency installation.
- Preserve host callback-array identity checks at the MC-owned boundary and normalize system prompts through the public transcript API. Repair Windows/recovery/test-cache/quiet-window fixtures without removing assertions, resetting the maintenance ledger or altering production waits.
- Rebuild the private Pi candidate as `@uika0114/pi-magic-context@0.44.3-uika.3` from the same tree in a `NODE_ENV`-clean shell. Bun 1.4.2 statically substitutes `process.env.NODE_ENV` at build time, so the uika.2 tarball compiled its test-storage backstop to `if (true)` and never resolved production storage paths. No source change; the runtime guard stays intact in source and the rebuilt dist keeps production branches reachable.
- Link the private fork purpose and net patch authority. Correct the old blanket attribution of Windows lint failures to CRLF Git blobs; this 1.0.0 candidate runs full Pi/shared lint directly. Preserve earlier raw-red/canonical-LF records and avoid mass-formatting unrelated source.
- Recover ordinary pending work only for the current session as soft signals (no cross-session factory re-arm), acknowledge pending-op stages from the shared batch-completion receipt so busy writer admission or failed required heuristics keep materialization obligations for retry, and align the `/ctx-wrapup` success prompt with the upstream wrapup contract (queued history materializes on the next context-busting model message; run `/ctx-flush` first for the very next message). Shared production functions and the dependency graph are unchanged. Status/evidence entry: `docs/execution/D2-Pi待办恢复与缓存安全.md`.

## Highlights by release line

### 0.21.x (current)

The most recent release line. Notable themes:

- **0.21.7** — Compressor cross-process safety (fixes GH #91), unified agent disable semantics, startup release announcements, auto-search ignores plugin-internal messages.
- **0.21.6** — Hidden subagent permission lock-down, TUI execute-threshold display, `doctor --issue` 64KB cap.
- **0.21.5** — Pi audit fixes wave 1.
- **0.21.4** — Issue #85 emergency-recovery loop fix, compaction markers graduated from experimental.
- **0.21.2** — Pi reference-identity boundary resolution, Pi subagent spawning.
- **0.21.1** — Pi parity sweep (44 audit findings), Pi multi-turn RPC harness, key-files plan v6 implementation.
- **0.21.0** — Sticky-injection multi-anchor persistence, per-project embedding resolution, project-local historian artifacts.

### 0.20.x

- Boundary-execution v8 (defer execute decisions out of mid-turn passes), short-context overflow recovery, Pi audit fixes batch.

### 0.19.x

- Deferred compaction-marker movement, JSONC parser resilience, doctor migration framework.

### 0.18.x

- OpenCode fallback-chain support, dreamer circuit breaker, structured failure reporting.

### 0.17.x

- Tag-owner composite identity overhaul (fixed cross-turn callID collisions corrupting conversation tags), schema migration v10, runtime-detected SQLite backend selector.

### 0.16.x

- Unified `@cortexkit/magic-context` CLI replacing per-plugin bins, harness adapters for OpenCode and Pi, doctor/setup/migrate flows, Electron `nativeBinding` for OpenCode Desktop.

### 0.15.x and earlier

See GitHub Releases. Older lines are kept for archival reference but should not be used — upgrade with `npx @cortexkit/magic-context@latest doctor --force` to refresh OpenCode's cached plugin.
