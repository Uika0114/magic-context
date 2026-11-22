# U1：Magic Context 0.49.71 上游同步与私有补丁收敛

将私有 Fork `@uika0114/pi-magic-context` 从上游基线 `0.44.3`（`8aa0c7bf`，当前私有候选 `0.44.3-uika.7`）同步至上游 `0.49.71`（Schema `v95`），生成候选 `0.49.71-uika.1`。

本轮目标仅限 **Pi 侧候选源码同步、私有补丁按退役原则收敛、纳入本轮确认的 5 项运行调优（MC-13）、共享核心 Dreamer 调度器批次取消信号（MC-14）及离线构建/测试验收**。因 Pi 与各 Hermes 实例（Mortis / sakiko / uika）已完成 `context.db` 物理拆库，Hermes 侧固定包 `0.44.3-uika.4`（Schema `v91`）与现役 Pi Web 部署切换不在本执行单内自动触发。

## 基线与边界

- **工作仓**：`D:/Pi/Extensions/magic-context`（分支 `develop`，当前 HEAD `68e5dac5`）。
- **上游目标**：`@cortexkit/pi-magic-context@0.49.71`（`upstream` 远端对应 tag / commit，Schema `LATEST_SUPPORTED_VERSION = 95`）。
- **宿主契约**：保持 [FORK.md](../../FORK.md) 与 [PATCH.md](../../PATCH.md) 的 G1 口径——目标宿主 `@earendil-works/pi-coding-agent@1.0.0`（及固定 C1 SDK `1.0.0+uika.1`）、Bun `1.4.2`、可选依赖 `sharp@0.35.5`。
- **核心上游收益**：
  1. 后台 Worker 线程化（`auto-search-worker.ts`、`chunk-embedding-write-worker.ts`、`raw-ordinal-warmup-worker.ts`、`compaction-marker-candidates-worker.ts`、`migration-worker.ts`）与主线程卡顿采样（`host-stall-profiler.ts`），解除 SQLite / 向量 / 历史预热对 Node 主事件循环的同步阻塞；
  2. Schema `v94/v95` 写放大拆分（`lkg_slot_chunks`、`session_replay_decisions`、`temporal_decisions` 独立表与冗余索引清理）；
  3. Dreamer `map-memories` / `verify` 5 条分批边查边存、`git grep -F` 预喂候选与 `verify-state.ts` 文件指纹跳过缓存，以及多步子代理动态超时（`timeoutMinutes + 5`）与首字看门狗。

## MC-01 ~ MC-12 私有补丁核对与收敛清单

按 [FORK.md](../../FORK.md)「上游同步与补丁退役」原则逐项核对 `8aa0c7bf..68e5dac5` 的 22 个非测试生产文件：

| 编号 | 所在文件与职责 | 0.49.71 合线动作 |
|---|---|---|
| **MC-01** | `packages/pi-plugin/package.json`、`scripts/clean-dist.mjs`、`scripts/check-bun.mjs`：私有包名 `@uika0114/pi-magic-context`、Pi `1.0.0` 锁、Bun `1.4.2`、`sharp: 0.35.5` | **保留并合入上游新增依赖**（如 `onnxruntime-web`、`@cortexkit/subc-client@0.11.1` 等），重生成冻结锁文件 |
| **MC-02** | `packages/pi-plugin/src/subagent-runner.ts`：`createRequire().resolve.paths()` 按宿主顺序解析嵌入式 Pi CLI | **核对保留**：若上游 `0.49.71` 未包含宿主顺序 `resolve.paths` 回退则保留 |
| **MC-03** | `packages/pi-plugin/src/subagent-runner.ts`：终态 `error/aborted/length` 优先于空文本或纯工具成功 | **核对退役或保留**：比对 `0.49.71` `subagent-runner.ts` 终态判定顺序，上游已等价覆盖则退役，否则保留 |
| **MC-04** | `packages/pi-plugin/src/commands/ctx-wrapup.ts`、`src/index.ts`：手动 wrapup 透传实时 `twoPass` 及条件化成功提示文案 | **核对保留**：保持 `twoPass` 透传与 GW 契约文案 |
| **MC-05** | `packages/pi-plugin/src/index.ts`、`src/context-handler.ts`、`packages/plugin/src/features/magic-context/storage-ops.ts`：撤除启动期跨会话广域恢复，仅在当前会话首个获准 context pass 执行 `recoverOrdinaryPiWork` 软恢复 | **对齐保留**：上游 `0.49.71` 拆分了 `pending-materialization.ts` 与 `lkg-recovery-*`，需在合并后确保工厂启动不触发全表跨会话重挂且当前会话软恢复与 clone 失效语义完好 |
| **MC-06** | `packages/pi-plugin/src/pi-historian-runner.ts`、`src/context-handler.ts`：持久化 `model_cooldown` 与恢复准入门禁 | **对照收敛**：上游新增 `shared/hidden-model-cooldown.ts` 与 `historian-failure-reason.ts`，核对持久冷却与临时门禁不吞恢复意图两条边界，删除被上游等价覆盖的重复代码 |
| **MC-07** | `packages/plugin/src/hooks/magic-context/read-session-formatting.ts`：4096 UTF-16 分块有界分词 | **核对保留**：上游未做有界分块则原样保留 |
| **MC-08** | `packages/plugin/src/shared/redaction.ts`：线性化脱敏扫描 | **核对保留**：比对上游 `redaction.ts`，未覆盖则保留 |
| **MC-09** | `packages/plugin/src/features/magic-context/pi-maintenance.ts`、`packages/pi-plugin/src/maintenance.ts` 及 `message-index-async.ts`、`dreamer/index.ts`、`dream-timer.ts`、`index.ts` 接线：`pi-web:maintenance:v1` 排空协议与 `activityRevision` | **完整保留并适配 Worker 入口**：新增的 Worker 客户端触发点（如 `auto-search-worker-client`、`chunk-embedding-writer`、`migration-worker-client`）需纳入 `withPiMaintenanceWork` 计数或确认其在既有 hook/后台作用域内受控 |
| **MC-11** | `packages/pi-plugin/src/context-handler.ts`：基于 `onBatchComplete` 批次完成回执确认待办阶段 | **对齐保留**：在 `0.49.71` 的 `execute-reclaim.ts` / `pending-materialization.ts` 管线中保留 `pendingBatchCommitted` 与必选启发式完成门禁 |
| **MC-12** | `packages/pi-plugin/src/commands/ctx-export.ts`、`src/commands/historian-export.ts`、`packages/plugin/src/shared/todowrite.ts`（`68e5dac5`）：`/ctx-export` 命令与 `todowrite` 提示词收窄 | **完整保留**：零冲突独立文件直接保留并在 `src/index.ts` 注册 |

## 新增固化项 MC-13（由运行态热修转入源码）

将 2026-11-21/22 在现役 `0.44.3-uika.7` `dist/` 上验证通过的 4 项调优及 1 项环境变量修复正式写入 TypeScript 源码并登记为 `MC-13`：

1. **Primer 聚类与跨度阈值调优**：
   - `packages/plugin/src/features/magic-context/primer-clustering.ts`：`PRIMER_CLUSTER_THRESHOLD = 0.815`（原 `0.85`）；
   - `packages/plugin/src/features/magic-context/dreamer/promote-primers.ts`：`PRIMER_MIN_SPAN_DAYS = 1`（原 `7`，保留 `distinctDays >= 2` 自然日门槛）。
2. **`ctx_search` 显式检索返回 Primer 完整答案**：
   - `packages/plugin/src/features/magic-context/search.ts`：`searchPrimers` 接收 `explicitSearch?: boolean`（由 `unifiedSearch` 透传 `options.explicitSearch`），当 `args.explicitSearch === true` 时返回未截断的 `primerText(primer)`，非显式调用（如 `auto_search`）仍返回 `previewText(primerText(primer))`。
3. **Pi `auto_search` 检索源纳入 `"primer"`**：
   - `packages/pi-plugin/src/auto-search-pi.ts`（及 `0.49.71` 对应的 `auto-search-worker.ts` / `auto-search-worker-client.ts`）：默认检索 `sources` 由 `["memory", "message", "git_commit"]` 扩充为 `["memory", "message", "git_commit", "primer"]`。
4. **`<user-profile>` 默认 0 注入预算与 SQLite 页缓存/内存映射默认值**：
   - `packages/plugin/src/hooks/magic-context/inject-compartments.ts`：`DEFAULT_USER_PROFILE_BUDGET_TOKENS = 0`（原 `4_000`）；
   - `packages/pi-plugin/src/inject-compartments-pi.ts`（及 `0.49.71` `user-profile-render.ts`）：`renderM1Pi` 移除 `Math.max(1, ...)` 最小 1 token 保底，改为 `Math.floor(profileBudget * 0.25)`；
   - `packages/plugin/src/config/schema.ts` 与 `packages/plugin/src/features/magic-context/storage-db.ts`：`sqlite.cache_size_mb` 默认值设为 `256`（原 `64`），`sqlite.mmap_size_mb` 默认值设为 `2048`（原 `0`）。
5. **Pi Dreamer 会话目录支持 `PI_CODING_AGENT_SESSION_DIR`**：
   - `packages/pi-plugin/src/dreamer/retrospective-raw-provider-pi.ts`（第 49–59 行）与 `packages/pi-plugin/src/dreamer/primer-raw-provider-pi.ts`（第 116–126 行）：当未显式传入 `deps.sessionDir` 时，优先读取 `process.env.PI_CODING_AGENT_SESSION_DIR?.trim()`（存在时仍以 `nested = true` 扫描项目子目录），未设置环境变量时再回退至 `join(mod.getAgentDir(), "sessions")`。

## 新增共享核心项 MC-14（Dreamer 分组调度器批次取消信号，承接 HMC-14）

先核对上游 `0.49.71` 的 `packages/plugin/src/features/magic-context/dreamer/task-scheduler.ts` 是否已提供等价批次取消机制；若仍未提供，作为共享核心向后兼容可选扩展落地并登记为 `MC-14`（未传 `signal` 的 Pi / OpenCode / OMP 默认路径行为完全不变）：

1. **可选取消信号契约**：
   - `packages/plugin/src/features/magic-context/dreamer/task-scheduler.ts`：`RunDueTasksDeps` 新增可选 `signal?: AbortSignal`（`runDueTasksForProject` 与通过 `Omit<RunDueTasksDeps, "now">` 派生的 `runManualDream` 均自动接收并透传至 `runDomainGroup`）。
2. **抢锁、子任务边界与取消记账规则**：
   - 抢占 domain lease 前及手动运行等锁轮询（`LEASE_WAIT_POLL_MS`）中若 `deps.signal?.aborted` 为真，立即停止等待并返回，不记 `deferredBusy`、不改写 `dream_task_state`；
   - `runDomainGroup` 的同组任务循环头（在 `reacquireOwnedLease` 续租与 `evaluateTaskGate` 重检之前）检查 `deps.signal?.aborted`：若已取消则直接 `break` 跳过后续未启动任务（不调用 `executor`、不写 `advanceAfterRun` 或 `recordTransientFailure`，保留原 `next_due_at` 与 `retry_count`），由外层 `finally` 正常执行 `releaseLease`；
   - 当前已启动任务在执行期被取消（`deps.signal?.aborted` 为真且 `outcome.status !== "completed"`，含 `executor` 因 abort 抛错）时，不在调度器层调用 `recordTransientFailure` 扣减重试额度或推进 `next_due_at`，直接 `break` 并释放租约。
3. **下游衔接边界**：
   - 本仓仅交付并验证 `MC-14` 调度器契约；待后续 HMC 升级固定 MC 包至 `0.49.71-uika.1`（或后续版本）时，由 HMC `bridge/runtime.mjs` 在 `dreamerRunDue` / `dreamerRunManual` 透传 `signal: execution.controller.signal` 正式消项 `HMC-14`。

## 实施与验证步骤

1. **拉取上游基线并建立候选分支**：
   - 在 `D:/Pi/Extensions/magic-context` 获取上游 `0.49.71` 提交（或导入 `@cortexkit/pi-magic-context@0.49.71` 源码快照），基于 `develop`（`68e5dac5`）合并。
2. **逐项合入 `MC-01 ~ MC-12`、`MC-13` 与 `MC-14`**：
   - 解决 `index.ts`、`context-handler.ts`、`dreamer/index.ts`、`message-index-async.ts`、`package.json` 五处冲突；
   - 落地 `MC-13` 五处源码修改与 `MC-14` Dreamer 调度器可选 `signal` 取消边界，补充对应单元测试（Primer 显式/非显式检索长度、`auto_search` 含 `primer` 源、`DEFAULT_USER_PROFILE_BUDGET_TOKENS = 0` 时 `m[0]/m[1]` 零注入、`PI_CODING_AGENT_SESSION_DIR` 目录解析、`task-scheduler.test.ts` 同域多任务中途 abort 未启动任务零调用且不扣重试并释放租约 / 手动等锁期 abort 立即退出）。
3. **离线测试、类型检查与 Schema 迁移演练（G1/G2 范围）**：
   - 运行 `bun run typecheck` 及 `MC-01 ~ MC-14` 关联回归测试套件；
   - 执行 `bun run --cwd packages/pi-plugin build` 与 `npm pack --ignore-scripts` 产出 `@uika0114/pi-magic-context@0.49.71-uika.1` tarball；
   - **隔离副本迁移验证**：复制现役 Pi `context.db`（`v91`，约 `1.80 GB`）到临时隔离目录，用新包执行 `v91 → v95` 迁移，核验 `lkg_slot_chunks` / `temporal_decisions` 拆表耗时、索引清理及 `Primer #1` / 记忆检索完整性（严禁直接拿现役库做未验迁移）。
4. **文档同步与本地提交**：
   - 更新 `PATCH.md`（记录 `0.49.71-uika.1` 基线、已退役补丁与新增 `MC-13`、`MC-14`）；
   - 按 `D:/Pi/Extensions/AGENTS.md` 定点暂存并完成本地提交。现役 Pi Web 安装切换待离线构建与副本迁移验收通过后另行确认执行。
