# U1：Magic Context 0.49.71 上游同步与私有补丁收敛

将私有 Fork `@uika0114/pi-magic-context` 从上游基线 `0.44.3`（`8aa0c7bf`，当前私有候选 `0.44.3-uika.7`）同步至上游 `0.49.71`（Schema `v95`），生成候选 `0.49.71-uika.1`。

目标是 **Pi 侧离线候选**：同步上游、逐项复核私有补丁、按裁决纳入 MC-13、实现共享 Dreamer 批次取消（MC-14），并完成候选的离线验收。Pi 与 Hermes 各实例物理拆库；本单不触及现役 Pi Web、Hermes 固定包 `0.44.3-uika.4`（v91）、共享配置、现役库或部署。

**当前状态：**本地候选分支 `feat/mc-u1-0.49.71` 已完成固定版本合线和定向源码回归。最终 `0.49.71-uika.1` tarball 的 G1 正常装配与 G2 合成迁移在公开 Pi / 固定 C1 两图均通过；完整 Pi 套件未记绿。见[候选交付与离线验收 Record](../research/2026-11-23-Record-MC-U1候选交付与离线验收.md)。未推送、未切换现役。

## 基线与边界

- **工作仓**：`D:/Pi/Extensions/magic-context`，`develop@81dea01de321becd223b1b89aaee670c5f8f0b6e` 为审查时文档 HEAD；`68e5dac5a9bdf5acb40c1eb038d112805b0f94bc`（`68e5dac5`）为固定私有代码基线，后续文档提交不改变该基线。开工前重核工作区与新增提交归属。
- **上游目标**：[v0.49.71](https://github.com/cortexkit/magic-context/releases/tag/v0.49.71) 必须解引用至 `db30d54adb5075bceb948125b8214ca083046a31`（`db30d54a`），Schema `LATEST_SUPPORTED_VERSION = 95`。仅以该 Git 提交为来源；npm 包只可作为制品对照。
- **宿主契约**：保持 [FORK.md](../../FORK.md) 与 [PATCH.md](../../PATCH.md) 的 G1 口径——目标宿主 `@earendil-works/pi-coding-agent@1.0.0`（及固定 C1 SDK `1.0.0+uika.1`）、Bun `1.4.2`、可选依赖 `sharp@0.35.5`。
- **核心上游收益**：
  1. 后台 Worker 线程化（`auto-search-worker.ts`、`chunk-embedding-write-worker.ts`、`raw-ordinal-warmup-worker.ts`、`compaction-marker-candidates-worker.ts`、`migration-worker.ts`）与主线程卡顿采样（`host-stall-profiler.ts`），解除 SQLite / 向量 / 历史预热对 Node 主事件循环的同步阻塞；
  2. Schema `v94/v95` 写放大拆分（`lkg_slot_chunks`、`session_replay_decisions`、`temporal_decisions` 独立表与冗余索引清理）；
  3. Dreamer `map-memories` / `verify` 5 条分批边查边存、`git grep -F` 预喂候选与 `verify-state.ts` 文件指纹跳过缓存，以及多步子代理动态超时（`timeoutMinutes + 5`）与首字看门狗。

## MC-01 ~ MC-12 私有补丁核对与收敛清单

按 [FORK.md](../../FORK.md) 的退役原则，以 `8aa0c7bf..68e5dac5` 的完整净差异逐项核对。表内文件是入口，需沿实际调用链覆盖同一补丁涉及的生产路径；编号沿用 [PATCH.md](../../PATCH.md)，不补造 MC-10。

| 编号 | 所在文件与职责 | 0.49.71 合线动作 |
|---|---|---|
| **MC-01** | Pi 私有包身份、Bun、固定宿主与构建清理 | **按行为保留**：保留私有身份、精确锁与必要清理边界，保留上游新增 Worker/外置依赖及资产构建；在干净输出验证，不整段盖回旧脚本。用冻结安装重现依赖闭包，含当前已存在的 `onnxruntime-web`、`@cortexkit/subc-client@0.11.1`。 |
| **MC-02** | `packages/pi-plugin/src/subagent-runner.ts`：`createRequire().resolve.paths()` 按宿主顺序解析嵌入式 Pi CLI | **核对保留**：若上游 `0.49.71` 未包含宿主顺序 `resolve.paths` 回退则保留 |
| **MC-03** | `packages/pi-plugin/src/subagent-runner.ts`：终态 `error/aborted/length` 优先于空文本或纯工具成功 | **保留**：目标提交仍先处理空文本/工具-only，再判终态错误。保留三种错误、健康空答/工具回合的对照。 |
| **MC-04** | `packages/pi-plugin/src/commands/ctx-wrapup.ts`、`src/index.ts`：手动 wrapup 透传实时 `twoPass` 及条件化成功提示文案 | **核对保留**：保持 `twoPass` 透传与 GW 契约文案 |
| **MC-05** | `packages/pi-plugin/src/index.ts`、`src/context-handler.ts`、`packages/plugin/src/features/magic-context/storage-ops.ts`：撤除启动期跨会话广域恢复，仅在当前会话首个获准 context pass 执行 `recoverOrdinaryPiWork` 软恢复 | **对齐保留**：上游 `0.49.71` 拆分了 `pending-materialization.ts` 与 `lkg-recovery-*`，需在合并后确保工厂启动不触发全表跨会话重挂且当前会话软恢复与 clone 失效语义完好 |
| **MC-06** | `packages/pi-plugin/src/pi-historian-runner.ts`、`src/context-handler.ts`：持久化 `model_cooldown` 与恢复准入门禁 | **对照收敛**：上游新增 `shared/hidden-model-cooldown.ts` 与 `historian-failure-reason.ts`，核对持久冷却与临时门禁不吞恢复意图两条边界，删除被上游等价覆盖的重复代码 |
| **MC-07** | `packages/plugin/src/hooks/magic-context/read-session-formatting.ts`：旧私有 4096 UTF-16 分块 | **全量复核后退役**：保留分块回归导致整串 BPE 压力估算偏移（候选 2554 / 固定上游 2550），影响准入。恢复 `db30d54a` 整串 BPE，以跨边界文本、有效代理对及特殊 token 回归固定精确值；不承诺长输入的整次调用时延上限。 |
| **MC-08** | `packages/plugin/src/shared/redaction.ts`：线性化脱敏扫描 | **核对保留**：比对上游 `redaction.ts`，未覆盖则保留 |
| **MC-09** | Pi 维护事件与 `activityRevision`；计数须覆盖 indexing、startup、Historian、recomp（`pi-recomp-runner.ts`）、嵌入（`commands/ctx-embed.ts`）等现有接线 | **按真实生命周期接线**：用原 ledger，不能以调用方 Promise 返回代替 Worker 排空。跟踪 auto-search deadline detach/独立 backfill、chunk embedding 写入、warmup、marker 和迁移的真实派发与收尾；只计承接的实际工作，不把空闲 Worker 常驻计为忙。验收见下。 |
| **MC-11** | `packages/pi-plugin/src/context-handler.ts`：基于 `onBatchComplete` 批次完成回执确认待办阶段 | **对齐保留**：在 `0.49.71` 的 `execute-reclaim.ts` / `pending-materialization.ts` 管线中保留 `pendingBatchCommitted` 与必选启发式完成门禁 |
| **MC-12** | Pi adapter `src/commands/ctx-export.ts`、`src/commands/historian-export.ts` 与 `src/tools/todowrite.ts` | **保留净行为**：在适用入口保留当前 Session 的只读导出及窄化的待办提示词；核对命令注册、类型与原提示词测试，不假设必然零冲突。 |

## MC-13：已确认运行调优与验收边界

依据[隔离实测 Record](../research/2026-11-23-Record-MC-U1上游同步前隔离实测.md) 审读结果，5 项调优裁决如下：

1. **Primer 聚类 / 晋升（已确认）**：共享 `primer-clustering.ts` 采用 `PRIMER_CLUSTER_THRESHOLD = 0.815`、`PRIMER_MIN_SPAN_DAYS = 1`，保留至少两个不同 UTC 日期且最早、最晚支持样本间隔满 24 小时（跨 UTC 午夜不足 24 小时不晋升）。验阈值两侧、同日、跨午夜不足 24 小时及恰满 24 小时。
2. **显式 `ctx_search`（已确认）**：仅显式调用给模型的最终工具结果返回完整 Primer 答案。覆盖 `search.ts::searchPrimers` 普通、FTS、向量及 rerank 结果路径，断言长答案尾哨兵完整送达；非显式路径继续限长。
3. **自动检索纳入 Primer（已裁决：受控开启 Pi 可靠回执路径）**：在 `packages/pi-plugin/src/auto-search-pi.ts` 的自动检索 `sources` 中纳入 `"primer"`，严格限定于具备可靠消息 Entry ID 的新回合生成提示并落盘持久化回执；已有回执的旧回合（含同进程热重放、切分支恢复与关库冷进程重启）一律原样回放当时的 `hint`/`no-hint` 字节，缺少可靠 Entry ID 或无持久回执的旧消息/legacy/fallback 路径不得补查重搜，其他未具备等价回执契约的宿主不开启。将首次命中、更新 Primer 后旧回合冷热重放前缀序列化字节不变、新回合命中新答案及无证据拒绝重查正式收进回归套件。
4. **用户画像默认 `0` 注入；SQLite 包内默认值保持上游 `64 MiB / 0`（已裁决）**：画像预算默认设为 `0`，在共享和 Pi 的实际预算分配点保证未显式指定正预算时 `m[0]/m[1]` 零注入，显式正预算仍生效（不承诺零读取/分词）。**SQLite 包内 Schema 与连接默认常量保持上游 `64 MiB / 0` 不变**（不将 `256 MiB / 2 GiB` 写入包内共享默认，单实例调优仅走各自 `magic-context.jsonc` 配置覆写）。
5. **会话根目录布局（已裁决）**：默认会话根保留一层编码 `cwd` 子目录枚举；CLI 的 `PI_CODING_AGENT_SESSION_DIR` 与显式目录按平铺根目录读取（不递归扫子目录）并保留 JSONL 头项目归属校验；嵌入 SDK 遵循宿主明确会话目录契约，不凭进程环境变量推断会话目录。

## 新增共享核心项 MC-14（Dreamer 分组调度器批次取消信号，承接 HMC-14）

目标提交的共享 `task-scheduler.ts` 未提供等价取消。拟在 `RunDueTasksDeps` 增加可选 `signal?: AbortSignal`，手动和自动共用；未传信号的 Pi / OpenCode / OMP 路径保持原行为。

1. 两入口在首次持久化操作前短路预取消：自动早于 `planDueTasks`（含 prune/reconcile/seed）与 gate 失败推进；手动早于补种、重检和状态推进。已在取消发生前完成的提交不逆写。
2. 抢锁前检查；手动等锁必须可被 signal 立即唤醒，并在唤醒后、每次重抢前复查。取消退出不报 `deferredBusy`、不调用未启动的 executor、不修改这些任务的 retry/due，不释放别人的锁。取得自有租约后，由原 `finally` 释放；每个同域任务进入续租和 gate 前再次检查。
3. 正在执行的任务走调用方已有取消语义；只抑制**由取消造成**的失败/跳过记账，已完成或已持久结算的任务和独立真实失败照常结算。不要用“已 abort 且非 completed”一刀切吞掉真实错误。等当前执行清理完成再释放租约，保留原有完成回执和任务顺序。
4. 本仓仅交付共享调度器契约。HMC 固定包变更另行立项，覆盖实际装载/export、`dreamerRunDue` / `dreamerRunManual` 透传和跨仓离线联验，不能以 U1 通过消项 HMC-14。

## 实施与验证步骤

1. **裁决后才合线。** 核对 `develop`、固定基线和 upstream tag→commit；保持工作区现有主树，若需新分支/工作树按规则单独说明并获准。按行为合入 MC-01～MC-12、获准的 MC-13 和 MC-14；只有复验等价才退役私有补丁。
2. **源码与排空门禁。** 运行仓库适用的类型、锁、lint、Pi 和受影响共享回归；保留固定 C1 对照。用受控 Worker 验证：pause 后拒绝新根任务；caller 已返回而 detached/回填/写入仍在处理时 probe 不能报空闲、seal 不能成功；资源清理后可 seal，空闲池不永久算忙；保留 `activityRevision` 的原语义。取消回归包含预取消不写、外部持锁及取消撞释放（零 executor、不改锁代次/retry/due、不假报 busy）、同域后继未启动、已完成仍结算、独立失败和无 signal 对照。
3. **G1 真实制品装配。** 沿用[此前 G1 的证据分层](G1-Pi-1.0.0候选.md)：公开开发图、固定 C1 SDK 和正常安装图分别验证。用 Bun 1.4.2 冻结安装，默认禁用 lifecycle scripts；从干净输出执行 Pi 包构建，在 Pi 包目录 `npm pack --ignore-scripts`。核源码、锁、SDK、tarball 指纹，解包核对 worker/chunk/exports/native/外置 SDK（含 `pi-ai`）与依赖来源。在隔离正常装配的 Pi 1.0.0 / C1、目标 Node 上验证包能装载/执行适用 Worker 和子代理路径，仅导入成功不算兼容；不接入真实 Provider。
4. **G2 合成库迁移演练。** 由固定 v91 源码或可追溯等价 schema 创建临时库和合成记录；启动新包在该副本实走 v91→v95、再打开一次。验证完整性、索引、热 LKG 拆出/过期 LKG 按上游规则处置、回放和 temporal 决策、Primer/记忆检索、失败后的事务与可重试边界、耗时及磁盘增长。以独立 v91 合成备份演练回退；旧包应拒开 v95，绝不通过跳过 schema fence 回退。禁止读取、裸拷贝或改动现役库；若将来确需生产尺寸样本，另行取得权限，采用 SQLite 一致快照，仍只在隔离副本演练。
5. **候选收口仅在后续实施授权内。** 记录每项保留/退役及证据，同步所属文档、定点提交。源码、制品、迁移和现役验收分别记账；现役切换与发布不在本单。
