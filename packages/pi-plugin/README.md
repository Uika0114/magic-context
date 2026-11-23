# Magic Context — private Pi candidate

`@uika0114/pi-magic-context@0.49.71-uika.1` is a private candidate based on upstream Magic Context `0.49.71`. Its Pi peer and development baseline is exactly `1.0.0`; the G1 validation target is the fixed C1 `1.0.0+uika.1` SDK artifact, not whichever SDK happens to be installed locally. The previous `0.44.3-uika.1` through `0.44.3-uika.7` candidates remain frozen history, not substitutes for this target's validation.

This fork preserves embedded-host CLI resolution, terminal failure diagnostics, manual two-pass propagation, current-session pending-op soft recovery with batch completion receipts, failure cooldown and recovery admission, bounded tokenization, redaction performance, and opt-in process-local maintenance cooperation. It retains one shared core source for the Pi adapter and future cross-harness work. It does not introduce a Hermes adapter or restore upstream's retired `/ctx-session-upgrade` flow.

Local source reviews and fixture checks are not installed-runtime, real-provider, migration, OMP, or Hermes compatibility evidence. OMP code paths and bundled TypeBox behavior remain present, but this candidate does not claim OMP `>=17.1.7` compatibility.

The `.7` increment adds optional `activityRevision` to existing `pi-web:maintenance:v1` public replies, distinguishing actual activity between probes from empty periodic checks. The prior `.6` artifact does not contain this increment; it does not enable Web restart, change scheduling, add a new ledger or call models. See [maintenance public boundary](../../PATCH.md#maintenance-public-boundary).

---

## What it does

Magic Context is a context engine that keeps long Pi sessions productive by:

| Feature | What it does |
|---|---|
| **Tagging + drops** | Tags every assistant/user/tool message with `§N§ ` so you can drop specific turns later via `ctx_reduce` |
| **Historian** | Background subagent compresses old conversation into compartments + facts at threshold pressure or commit boundaries |
| **`<session-history>` injection** | Prepends compressed history into the system prompt every turn so the agent never loses context |
| **Project memories** | Persistent cross-session knowledge store with embedding-based semantic search |
| **Dreamer** | Scheduled background subagent that consolidates, verifies, archives, and improves stored memories |
| **Auto-search hint** | When user prompts mention previously-discussed topics, appends a compact memory hint |
| **Note nudges** | Surface deferred intentions at natural work boundaries (commit, todo completion, historian publication) |
| **Cross-harness sharing** | Memories written from OpenCode appear in Pi (and vice versa) for the same project |

---

## Installation

This private fork is not published to npm. Do not use the upstream setup wizard or an unpinned `@latest` command to install it: those select the public package and can change configuration.

Candidate delivery uses an actual tarball built from a clean source commit, its recorded SHA-256/SRI, and a normal dependency installation paired with the fixed C1 SDK. Source, dependencies, build, candidate preparation, isolated runtime acceptance, and live enablement remain separate gates. Do not install or link this source directory into a live Pi profile.

The package retains Pi and OMP extension entry metadata. OMP's legacy Pi loader mapping, child-process behavior, and the shared database remain upstream code paths, not additional compatibility claims.

---

## Configuration

Magic Context reads the shared CortexKit config (project overrides user):

1. `$cwd/.cortexkit/magic-context.jsonc`
2. `~/.config/cortexkit/magic-context.jsonc`

Session discovery follows the active host. Relative `pi.subagent_extensions` are deliberately isolated by host: plain Pi resolves them from `~/.pi/agent`, while a positively identified OMP process uses `PI_CODING_AGENT_DIR` when set and otherwise derives the active `~/.omp` config/profile agent directory.

### Minimal config

```jsonc
{
  "$schema": "https://raw.githubusercontent.com/cortexkit/magic-context/master/assets/magic-context.schema.json",
  "enabled": true,
  "historian": {
    "pi": {
      "model": "anthropic/claude-haiku-4-5"
    },
    "omp": {
      "model": { "model": "opencode/claude-haiku-4-5", "thinking_level": "auto" }
    }
  },
  "embedding": {
    "provider": "local"
  }
}
```

OMP uses `historian.omp ?? historian.pi` and `dreamer.omp ?? dreamer.pi`; leaving the OMP blocks absent preserves existing Pi-compatible configuration. OMP supports `off`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`, `inherit`, and `auto` thinking levels.

For the full configuration reference (including dreamer, auto-search, and experimental features), see [CONFIGURATION.md](https://github.com/cortexkit/magic-context/blob/master/CONFIGURATION.md) in the main repository — OpenCode, Pi, and OMP share the same schema.

---

## Slash commands

All commands trigger `triggerTurn: false` (never sent to the LLM):

| Command | What it does |
|---|---|
| `/ctx-status` | Live token breakdown + queued ops + cache state |
| `/ctx-export` | Export the current Pi session's saved Historian summaries and run records |
| `/ctx-flush` | Force-process pending ops queue |
| `/ctx-recomp` | Rebuild compartments from raw history (heavy operation) |
| `/ctx-wrapup [messages_to_keep]` | Compact older live history while keeping the newest N messages raw |
| `/ctx-dream` | Trigger a dream run on demand |

### Historian export (Pi-only)

`/ctx-export` takes no arguments and uses the calling Pi session and the already-open MC database. It is included in private `.5` and later candidates, not the earlier `.4` artifact; build, packaging, installation and runtime acceptance remain separate gates. It is registered for Pi, not as a new OMP command.

Each invocation creates:

```text
<session cwd>/.pi/historian/<Name>_<SessionID>/<local export timestamp>/
  history.md
  history.json
```

- `history.md` contains the session title, summary titles and complete P1 (or legacy flat) bodies. No export metadata, range notices or generated commentary is added; original summary formatting is preserved.
- `history.json` contains all saved summary tiers, Historian attempts and relevant child-invocation records, including stored errors and task descriptions. It has no list-page or context-budget truncation.
- The name comes from the latest `session_info` in the exact current session file, so a sidebar rename need not update the running instance first. Unpersisted/in-memory sessions use their in-memory name; an absent name becomes `未命名` in the directory/title, while JSON retains null. Filenames receive only necessary filesystem conversions. Old export directories are not renamed or deleted.
- The command takes a committed read-only data snapshot. It does not flush, run/wait for Historian, recompact, call a model, migrate the database, export the raw conversation or collect provider-response archives. Previously replaced summary versions cannot be recovered by this command. Existing diagnostic text is preserved, not reconstructed.
- Empty history still produces both files; Markdown then contains only the session title. File failures report their cause and may leave partial files in the new directory. Existing exports are never overwritten.

The normal non-model status receipt shows the directory and counts, not exported content. In Pi-Web, use the existing file tree to preview/download the files; there is no automatic download or application launch. The normal status receipt may append a non-model session entry; reading the name itself never changes the source session file.

Exports contain private summaries and diagnostics, not a sanitized report. The command does not edit Git configuration. When the cwd is tracked, add the matching ignore rule yourself, for example in that cwd's `.gitignore`:

```gitignore
/.pi/historian/
```

---

## Storage

Magic Context stores everything in a single shared SQLite database at:

```
~/.local/share/cortexkit/magic-context/context.db
```

When a host isolates `XDG_DATA_HOME` per process, set
`MAGIC_CONTEXT_STORAGE_DIR` to the absolute, complete shared Magic Context
storage directory. The explicit path takes precedence over the XDG-derived path
and does not change Pi's own configuration or session directories. The host must
propagate one identical value to every process that shares the database; Magic
Context never originates this variable from its default. This affects the
harness-side database only, not `subc` daemon state. Mixed-version processes on
one directory still block migrations until all processes use a compatible build.

This is the **same database** the OpenCode plugin and OMP extension use. Tables are scoped by:
- `harness` column (`'pi'` or `'opencode'`) for session-scoped data; OMP intentionally uses `'pi'`
- `project_path` (resolved git root) for project-scoped data (memories, embeddings, dreamer runs)

Memories and dreamer state are shared across all three harnesses for the same project; per-session tagging stays correctly attributed.

Storage failures are fatal — Magic Context will refuse to register hooks rather than run with ephemeral state, since that would let context grow unbounded across restarts.

---

## Cross-harness coherence

For semantic search to work across harnesses, every host must use the **same embedding model**. Magic Context detects a mismatch on Pi or OMP startup and warns:

```
WARN embedding model mismatch detected for project ...:
stored vectors use "openai-compatible:Qwen/Qwen3-Embedding-8B" but Pi is configured with "local:Xenova/all-MiniLM-L6-v2".
Cross-harness search will return zero results until vectors are re-embedded.
```

Configure `embedding` once in the shared `~/.config/cortexkit/magic-context.jsonc`; OpenCode, Pi, and OMP all read it. Use `$cwd/.cortexkit/magic-context.jsonc` only when that project intentionally needs an override.

---

## Tools available to the agent

| Tool | Action set | Purpose |
|---|---|---|
| `ctx_search` | n/a | Search memories + raw session history; returns ranked results with previews |
| `ctx_memory` | `write`, `delete` | Manage project memories explicitly (most writes happen via dreamer instead) |
| `ctx_note` | `read`, `write`, `update`, `dismiss` | Defer intentions for later — surfaced via note nudges at work boundaries |
| `ctx_expand` | `start`/`end`, `message`, `verbose` | Recover complete messages or expand a compressed conversation range |
| `ctx_reduce` | `drop` | Queue tagged turns for cache-safe removal from the live context |

`ctx_note`, `ctx_expand`, and `ctx_reduce` are session-scoped and are exposed in primary Pi/OMP sessions. Magic Context omits them from ephemeral `--no-session` child processes, where they would otherwise target the hidden child session; `ctx_reduce` is additionally omitted when compaction is disabled.

---

## Architecture & implementation

This package is part of the [magic-context monorepo](https://github.com/cortexkit/magic-context). Pi and OMP share the same adapter layer and core implementation:

| Pi-specific module | Responsibility |
|---|---|
| `context-handler.ts` | Pi `pi.on("context", ...)` adapter — tags, drops, runs nudges and auto-search |
| `subagent-runner.ts` | Re-invokes the current Pi/OMP host with `--print --mode json --no-session`; resolves relative allowlisted extensions from plain Pi's `~/.pi/agent` or an identified OMP host's active agent directory; and applies per-agent tool isolation |
| `tools/` | Pi `pi.registerTool` wrappers around the shared tool implementations |
| `commands/` | Pi `pi.registerCommand` wrappers for the `/ctx-*` slash commands |
| `dreamer/` | Pi-side adapter for the shared dreamer scheduler |
| `system-prompt.ts` | Pi `before_agent_start` injector for `<session-history>`, `<project-memory>`, `<project-docs>` |
| `config/` | Shared CortexKit config loader with legacy Pi migration fallback |

The unified [`@cortexkit/magic-context`](https://www.npmjs.com/package/@cortexkit/magic-context) CLI exposes separate `pi` and `omp` setup/doctor pipelines while both use this runtime adapter.

For deeper architectural detail, see the main repo's [ARCHITECTURE.md](https://github.com/cortexkit/magic-context/blob/master/ARCHITECTURE.md).

---

## Development and candidate builds

Use the repository-pinned Bun `1.4.2` and `bun install --frozen-lockfile --ignore-scripts`; changing a manifest requires an explicit same-version lock refresh followed by a fresh frozen install. The old `0.86`/`0.87` SDK aliases are retained upstream test fixtures, not the runtime or validation target.

From this package, `bun run typecheck`, `bun run lint`, and `bun run build` are the source checks. Ensure nested bare `bun` calls resolve to the same pinned version; choosing an absolute outer executable alone does not establish that. Run tests directly with `NODE_ENV=test` and the existing test preload in an isolated home/storage environment; inheriting `production` changes synthetic boundary and timer behavior. Do not use wrappers that run an unguarded install. Clear test flags before build/pack as described below. Tests and builds must not read live sessions/credentials, download embedding models, or call providers.

Both full Pi/shared lint scripts run directly on this candidate's source. The prior blanket claim that upstream Git objects inherently contain CRLF is corrected by a raw Git-object/literal-archive comparison; older Windows raw-red/canonical-LF records remain historical evidence, not this candidate's results. Preserve failures and fix only task-owned errors, without disabling rules or blanket-formatting unrelated source. The repository-root `PATCH.md` documents this source-check boundary and the remaining artifact checks; it is not an additional file shipped in the Pi package.

The D2/GW increment (current-session soft pending-op recovery, batch-completion receipts, and the `/ctx-wrapup` success-prompt alignment) has its own validation regime; status, evidence and current Gates: `docs/execution/D2-Pi待办恢复与缓存安全.md`. Its results are separate from the candidate source checks above and are validation-only, not candidate-artifact or live acceptance. Clear `NODE_ENV` (and test flags) from the environment before building or packing this package; see the execution doc for the incident history and current requirements.

Build cleanup uses `node scripts/clean-dist.mjs` and removes only generated entry/chunk JS. It preserves other files and assets; only `bun run clean` passes explicit `--all`. `bun run test:clean` verifies the boundary using test-owned directories without deleting real build outputs. These scripts are source-tree development tools, not runtime entrypoints.

Package from an independent archive of a clean source commit with `npm pack --ignore-scripts`. Inspect actual package files, the external/native dependency graph, SDK identity, and production audit separately. An audit of a development tree does not prove the packed production graph safe. Independent review is waived by the owner only for this Pi 1.0.0 G1; it is not recorded as PASS and does not waive the automatic checks or separate runtime authorization.

---

## License

MIT — see [LICENSE](https://github.com/cortexkit/magic-context/blob/master/LICENSE).
