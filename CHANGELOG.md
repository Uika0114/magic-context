# Changelog

Magic Context ships three npm packages from this repo (`@cortexkit/magic-context`, `@cortexkit/opencode-magic-context`, `@cortexkit/pi-magic-context`) and a Tauri dashboard. All three upstream plugin packages share a single version line and ship together. The dashboard tracks its own `dashboard-vX.Y.Z` tag line.

## Unreleased (private fork)

- Pi subagent token accounting now recognizes the Pi harness `AssistantMessage.usage` shape in `tokenObjectFromMessage` (fallback branch after the OpenCode `info.tokens`/`tokens` shapes), so `subagent_invocations` token columns stop recording zeros for Pi-path historian/editor/sidekick/dreamer children. Colocated `subagent-token-capture.test.ts` covers the Pi usage shape plus OpenCode regression; see PATCH.md MC-09. Offline verification only; no package identity or installation change.


- Docs: added root [FORK.md](./FORK.md) for the private fork's purpose, scope, non-goals, upstream synchronization, and patch retirement principles; linked it from README. Concrete implementation details remain in PATCH.md; no runtime behavior or package identity changed.
- Docs: added the root [PATCH.md](./PATCH.md) inventory of private differences, regression entrypoints, and maintenance proposals awaiting owner review; no runtime behavior or package identity changed.
- Tests: added a component-level control/treatment comparison for startup rehydration affecting another still-live session's background queue inside cache TTL, plus an actual factory/shutdown/re-init test showing same-process reload still needs recovery. Retained the existing manual-wrapup/rebuild signal checks; clarified that fresh local runtime state does not prove provider cache expiry. Recovery policy and production code remain unchanged.

- Prepared private Pi freeze-hardening candidate `@uika0114/pi-magic-context@0.40.1-uika.6` from `0.40.1-uika.5` on upstream commit `4e429da9fe69a9aa1adc1d8ed65d1b0169681efb` plus the private Pi `0.84.4` compatibility line. Automatic Pi Historian admission now shares persisted exponential cooldown across scheduling/execution, including deferred restart recovery; explicit `/ctx-wrapup` remains available. Recovery intent survives admission refusals and is consumed once at runner invocation (also on synchronous throws), with boundary/lease/cooldown/wrapup regressions. `model_cooldown` uses the existing fallback chain without short retries.
- Removed repeated-suffix secret-redaction scans and bounded BPE inputs to 4,096 UTF-16 code units without truncating message text. Added slow-input and cooldown regressions, including low/high-pressure restart recovery; made affected Windows test cleanup and source assertions independent of delayed WAL finalization and CRLF checkout.
- This commit prepares the local tarball identity only; installation, reload, and live runtime verification remain separate gates. Existing installed artifacts remain unchanged until a separately authorized install.

- Prepared private Pi repair candidate `@uika0114/pi-magic-context@0.40.1-uika.4` on upstream commit `4e429da9fe69a9aa1adc1d8ed65d1b0169681efb` plus the private Pi `0.84.4` compatibility line.
- `/ctx-wrapup` now threads the resolved project's `historian.two_pass` setting into every manual Historian chunk, matching trigger-fired Historian behavior. Pi subprocess failures now classify terminal `error` / `aborted` / `length` before empty assistant text so Provider error details remain diagnosable instead of degrading to `no_assistant`.
- Source verification passes strict Pi-package typecheck, changed-file Biome lint, a clean production build, 3/3 focused regressions, and 10/10 `/ctx-wrapup` tests. The complete runner file reports 85 pass / 4 pre-existing Windows baseline failures; the credential-sanitized Pi source suite reports 866 pass / 19 failures, all within the previous candidate's 21-failure Windows baseline.
- The installed `0.40.1-uika.3` Artifact remains the rollback baseline until the installation/reload gate. Direct Pi-package dependencies remain pinned exactly, production dependencies are unchanged, and the inherited `@huggingface/transformers` advisories remain outside this repair.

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
