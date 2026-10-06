# D2：Pi 待办恢复与缓存安全首修

2026-10-06。本页是 D2 实施与验证状态的唯一入口：授权事实、R01–R22 结果映射与 G 系列状态在此维护。设计条款、不变量与情景定义以[设计稿](../specs/pi-pending-recovery-cache-safety.md)为准，不在此复制。代码与测试实现由主 Agent 负责；本页维护方（general-purpose）只做文档、状态与证据维护，不修改产品代码／测试／依赖。

**当前状态（2026-10-06）：G1／GW 源码与 G2 制品准入均已通过；候选 `@uika0114/pi-magic-context@0.44.3-uika.4` 固定源 `9983e4ab`，详细身份／证据／局限性见「G2 执行记录」节（Run 回执 `g2-final-receipt.json`）。G3／G4 未授权未执行：未装现役、未 push／tag／部署、无真实模型请求，不签现役成功。**

## 授权事实与分工

- 2026-10-06 用户授权实施 D2 部件：设计稿 §5（工厂撤除广域恢复、当前 Session `context` 路径软恢复、`ordinaryRecoveryPreparedBySession` prepared 生命周期含 off 失效与 clone 目标失效）与 §6.2–6.3（Pi 调用点接入既有 `onBatchComplete` 局部 ack，按义务区分消费）。
- 手动命令契约已按上游既定分工核定，U1–U4 结论见[设计稿 §7](../specs/pi-pending-recovery-cache-safety.md)（合同正文唯一处）；静态核对轮已完成。GW 实施授权见下条；不实施 W1、不新增 schema、不部署。
- 2026-10-06（同日稍后）用户授权 GW 按上游契约收口实施（主 Agent）：修正 `commands/ctx-wrapup.ts` 成功提示条件（仅文案，不改发布／信号接线）并补真实命令 callback→暖 context→flush／自然 bust 行为回归；explore 同步只读映射既有恢复／竞争／branch／clone 测试，结果用于 M 系列核对。不新增阻断或持久强制状态；不开新分支，不 commit／tag／push／部署，不造候选制品。新增证据以 `gw-` 前缀记录于同一运行目录，旧 final 系列不覆盖；验证数据与收口结果见「GW 轮验证记录」节。
- 分工：主 Agent＝全部产品代码与测试实现；general-purpose＝文档、R 映射与证据维护，另按下方 G2 委派承担既定构建验收与产物核查（验收方案与代码／测试实现仍归主 Agent）。general-purpose 可独立只读核验代码或执行授权范围内的离线验收，但先与主 Agent 协调，不与其正运行的测试重复。
- G2 委派与执行授权（2026-10-06）：用户将 G2 候选制品构建与验收交 general-purpose，入口核对已完成（见「G2 准入核对与验收准备」节）；随后用户明确**允许本地提交本次任务相关变更并继续 G2**（不 push／tag／部署／真实 Provider）。候选版本定为 `0.44.3-uika.4`；主 Agent 完成 manifest＋lock 同步与新 Run `D:/Pi/Package-Lab/runs/mc-g2-0.44.3-uika.4-20261006-1843` 前置验证后按授权执行 freeze 本地提交（9983e4ab，24 路径）并委派正式执行；包级行为/native 夹具（verify-packed.mjs／verify-native.mjs）与 bundle 清单采集脚本（collect-bundle-inventory.mjs／audit-bundled.mjs）由主 Agent 实现，general-purpose 负责 hash 核对、双位置正式执行与回执。全链已收口（固定 commit/tgz hash/Run 回执见「G2 执行记录」节），G2 已过；freeze 前文档轮未 build/pack/装配、未改 manifest/lock/Gate 的边界同样保留。
- 实施基线（D2 初始阶段口径）：`develop` HEAD `f1bd6f8e0c3085bb774b48a9ccf92e0278dd0bb1` 工作树（当时未提交；其后按授权 freeze 为本地提交 `9983e4ab`）；未建分支，不 commit／tag／push；不运行现役实例或真实 Provider。源码检查边界沿用 [PATCH.md](../../PATCH.md) 的 G1 口径：固定 Bun `1.4.2`、Pi peer `1.0.0`、固定 C1 SDK `1.0.0+uika.1`；测试用隔离状态与合成数据。
- 本轮改动面（主 Agent，D2 初始阶段时点，当时未提交）：7 个 tracked 文件修改＋3 个新测试文件；**产品代码仅 `packages/pi-plugin/src/index.ts` 与 `context-handler.ts` 两个文件，共享生产函数／manifest／lock 均无修改**。
- GW 轮改动面（主 Agent，2026-10-06 已收口；完整性回执见「GW 轮验证记录」）：产品代码在 D2 两文件外仅新增 `packages/pi-plugin/src/commands/ctx-wrapup.ts` 成功提示文案改动（此前“仅两产品文件”口径自本轮起按此扩展），新提示为 “queued and materializes on the next model message that busts context. If you want it applied on the very next message, run /ctx-flush first.”，未改发布／信号接线（对 HEAD 除该提示替换外完全相同）；测试新增 `packages/pi-plugin/src/commands/ctx-wrapup-context.test.ts`（5 条：4 条命令→context 契约＋M6 分支导航）与 `context-handler.test.ts` 的 M4／M5 两条，并扩展 `packages/pi-plugin/src/pending-recovery-fixture.test.ts`（暴露 context helper 与可选合成尾部，原 fixture 调用不变）。共享生产函数／manifest／lock 仍无修改；最终改动面以 `git status` 为准。

## 源码完成与只读核对

主 Agent 报告 D2 与局部 ack 已完成；本页维护方已做只读 diff 核对（2026-10-06），与下述说明一致：

- `packages/pi-plugin/src/index.ts`：`startPiMagicContextRuntime` 中两个广域恢复 try 块整体移除（`getSessionsWithPendingPiMarker` 的 marker rehydrate 循环、`getSessionsWithPendingOps` 的全会话硬信号循环），两查询导入删除；`handlePiCloneSessionStart` 返回 inheritance，`kind === "migrated"` 时对目标调 `invalidatePiOrdinaryRecovery(sessionId)`（迟到继承重查持久工作，含无 marker pending ops）。
- `packages/pi-plugin/src/context-handler.ts`：新增模块级 `ordinaryRecoveryPreparedBySession` Set 与导出 `invalidatePiOrdinaryRecovery`；`recoverOrdinaryPiWork` 以 prepared 守卫，`depth=null`／marker 读取抛错按 `status=retry` 返回不伪空，成功后仅发 `signalPiDeferredMaterialization`／`signalPiDeferredHistoryRefresh` 两个软信号，并经 `trackSessionForProject` 共享既有 LRU；调用点位于 `reconcilePiCompactionMode` 提交之后、`!options.compactionOff` 门内（注释明确 off pass 不 prepare、恢复不授 bust ride）；`clearPiCompactionOffInMemoryState` 增加 `invalidatePiOrdinaryRecovery`（off→on 失效走真实模式转换接线）；`materializationSatisfiedThisPass`／`pendingOpsAppliedThisPass` 旧标志删除，pending 阶段改由 `onBatchComplete` 回执确认（hard／soft 物化消费等 required heuristic 完成，history 独立回执，marker CAS／失败保留——按主 Agent 报告，行为细节以测试为准）。
- 终检修改（主 Agent，最终复验前）：删除 `runPipeline` history 消费点一处已不可达的旧内层 contention 分支——history 回执已在消费点以 `!injectionResult.contentionExhausted` 排除 contention（contention fallback 不是刷新后的投影），外层仍保留软义务与 marker 保留逻辑（`preserveDeferredMaterializationForMarkerDrain` 提前至 contention 判定），不改行为。本页维护方只读核对 diff 与此一致。
- 测试面：重写 `startup-rehydration-context.test.ts`／`startup-rehydration-signals.test.ts`；新增 `pending-recovery-ack.test.ts`、`pending-recovery-factory.test.ts`、`pending-recovery-fixture.test.ts`（共享夹具）；`signal-peek-drain.test.ts` 两条 runPipeline 源码形状断言按新实现更新合同，peek-then-drain 守护断言保留不删；`apply-operations.test.ts` 增回执契约；`context-handler.test.ts` 重做 pure-defer 基线。
- 改动面以 `git status` 为准（7 个 tracked 源码／测试文件＋3 个新测试文件；另含本页维护方更新的文档，见「现行说明同步落地」节——spec 与本执行页为新文件）；行数统计不作事实口径。biome 格式化已应用于改动文件（format-01／02／format-shared-01）。

## R01–R22 结果映射

情景与必须观察到的结果以设计稿 §9.2 为准，本表只记状态与证据。证据基准目录：`D:/Pi/Package-Lab/runs/mc-pending-recovery-20261006/logs/`（下表只写文件名；`sdk-c1-behavior-05.proof.json` 在目录根）。**G1 收口以 final 系列为准**：final-pi-full（1508/3/0，135 文件，含本表全部专项测试文件）、final-shared-callback（4/0）、final-lint（exit 0，14 warning／1 info）、final-c1-typecheck（exit 0）、sdk-bundle-04＋sdk-c1-behavior-05（proof PASS）；源码／测试覆盖哈希以 `source-check-final-manifest.json` 为准（原 `source-check-manifest.json` 保留供此前日志溯源）。表中各行的 -02／-07／-04 等文件名是各专项首次全绿记录，均被 final 系列复跑覆盖。R04 走真实 `reconcilePiCompactionMode` → `clearPiCompactionOffInMemoryState` 接线（设计稿 §9.2 注）。

| ID | 情景速查 | 状态 | 证据 |
|---|---|---|---|
| R01 | 暖 A 有普通待办，初始化／重复初始化 B | 已覆盖 | recovery-02.log（mock 级）＋pi-full-02.log（真实扩展 factory 实测）＋sdk-c1-behavior-04（固定 C1 真实 SDK：DefaultResourceLoader 同缓存 factory、resources-only 不硬化 A） |
| R02 | B 有自己的待办，B 真正进入 context | 已覆盖 | recovery-02.log＋sdk-c1-behavior-04（B 真实 context） |
| R03 | A 自身 resume／reload，暖 Provider 条件 | 已覆盖 | recovery-02.log＋sdk-c1-behavior-04（A resume 字节级前缀深相等） |
| R04 | enabled=false；首次 off；prepared/soft 的 off→on 转换 | 已覆盖 | recovery-02.log（真实 reconcile 接线）＋pi-full-02.log（disabled init 实测）＋sdk-c1-behavior-04（globally disabled init 不硬化 A） |
| R05 | session_start 被维护门禁拒绝，后来允许 context | 已覆盖 | recovery-02.log |
| R06 | 运行时晚安装／存储恢复后才有完整 handler | 已覆盖 | recovery-02.log |
| R07 | depth=null、marker 读取失败，之后成功 | 已覆盖 | recovery-02.log（两条，retry 不伪空） |
| R08 | 同一暖状态反复 context | 已覆盖 | recovery-02.log |
| R09 | 最初队列为空，后来正常新增工作 | 已覆盖 | recovery-02.log |
| R10 | soft 待办遇压力 execute／TTL idle／force | 已覆盖 | ack-07.log（三条真实回执） |
| R11 | 受保护项 no-op 批次，解除保护后遇合法 ride | 已覆盖 | ack-07.log |
| R12 | writer 准入 busy；heuristic 与 pending 阶段组合 | 已覆盖 | ack-07.log（真实 SQLite busy ×2＋重试）＋shared-callback-02.log |
| R13 | 正常 no-op／空批次 | 已覆盖 | ack-07.log＋shared-callback-02.log |
| R14 | 真正 prefix-only bust，scheduler 仍 defer | 已覆盖 | ack-07.log |
| R15 | required heuristic 抛错 | 已覆盖 | ack-07.log |
| R16 | optional reasoning persistence／统计失败 | 已覆盖 | ack-07.log（reasoning／stats 两条：不 re-arm 已服务 history） |
| R17 | marker-only／ops-only／两者都有；journal、CAS、publication 竞争 | 已覆盖 | recovery-02.log（组合×3）＋context-02.log（既有 contention/CAS 套件全绿） |
| R18 | clone 已完成或迟到继承 | 已覆盖 | pi-full-02.log（late ops-only clone 仅失效目标 prepared）。过程：factory-02 3/1 失败后修复 |
| R19 | /ctx-flush、system hash、stable-ID、有证明的 variant 变化 | 已覆盖 | recovery-02.log＋pi-full-02.log（/ctx-flush signal contract 5 条） |
| R20 | TTL=never／持续低压力与近期响应 | 已覆盖 | recovery-02.log |
| R21 | SDK 缓存同一 factory；只读资源加载；注册失败／discard | 已覆盖 | pi-full-02.log（真实扩展 factory：cached factory 重复注册、失败／discard）＋sdk-c1-behavior-04（固定 C1 真实 SDK：6 factories／5 合成 Provider 请求／0 networkAttempts；工厂 throw＋SDK discard 不硬化 A） |
| R22 | clear／switch／shutdown／LRU 淘汰后重新激活 | 已覆盖 | recovery-02.log（真实 LRU）＋pi-full-02.log（实际 before_switch／shutdown）＋sdk-c1-behavior-04（public session.reload 清运行时义务、获准 context 重新 arm 软工作） |

**R01–R22 全部已覆盖。** C1 行为验证核心判据（sdk-c1-behavior-05.proof.json，与 -04 同判据全过）：A 旧 provider messages 前缀深相等（prefixHash）、m0/m1 与 reasoning/tool 水位深相等（durableHash `08c8406a…`，跨 -03/-04/-05 三次运行一致）、待办保留 1、`materialization=true`、`hard=false`。M1–M7 已按上游契约完成映射并全绿（映射表、分层边界与最终回执见「GW 轮验证记录」）。

## GW 轮验证记录（2026-10-06，已收口——源码级）

产品增量唯一为 `commands/ctx-wrapup.ts` 成功提示文案对齐上游命令 reference 契约（发布／信号接线未改；对 HEAD 除该提示替换外完全相同）；回归测试走“实际 register 命令 → 真实 historian publish（仅 runner 输出为合成 stub）→ 真实 context handler”链路。本轮测试新增：`ctx-wrapup-context.test.ts` 5 条（4 条命令→context 契约＋M6 分支导航）与 `context-handler.test.ts` 的 M4／M5 两条；其余 M 项按映射复用既有套件（见下表）。

边界：M4／M5／M6 的 context 层测试使用 getBranch／appendCompaction test double，不运行真实 SDK journal 写入或 SessionManager 重建；既有 manager／clone 测试作分层补充；C1 SDK 多 factory 证据复用 G1，非本轮新 SDK 执行，也不冒充 GW 命令→原生 marker 整链。

### M1–M7 映射（预期结果按设计稿 §9.2／上游契约判定；文件均在 `packages/pi-plugin/src/`）

| ID | 覆盖与证据 |
|---|---|
| M1 命令／发布回调／提示真实性 | `commands/ctx-wrapup-context.test.ts`：真实注册 `/ctx-wrapup`＋real historian（synthetic runner）→ context 契约；成功提示带条件，失败不报 queued。gw-manual-07 |
| M2 暖低压保持原文与水位；flush／TTL 采用 | 同文件前 3 个模板 case；边界裁剪复用 `context-handler.test.ts` 既有 wrapup-then-flush boundary adoption（旧测试人工 signal、新测试补真实命令接线，分层组合不吹单一 SDK 整合）。gw-manual-07 |
| M3 易失态 clear 后仍 soft | 同文件 reload-then-flush＋复用 `startup-rehydration-context.test.ts` R01/R02/R03、R17 组合与 `pending-recovery-factory.test.ts` R22 before_switch/shutdown。R22 为 ops-only，不宣称完整 publication 跨真实进程重启已测；durablePrefix 仅 m0/m1/reasoning/tools，不含 compartment 水位 |
| M4 重复命令／更近目标竞争 | 前三 case（重复无新范围不重复 producer）；新增 `context-handler.test.ts` “M4: preserves a newer published range through CAS loss and warm replay, then presents and drains it once”：X 覆盖 entry-2，append X 时发布 Y 覆盖 entry-3/kept entry-4——本轮不呈现 Y、Y 与 soft 保留、warm 回放字节相同；下一显式 bust 呈现 Y 只留 fourth，Y 清且不重复 append。gw-marker-03 |
| M5 producer／native append 失败 | producer 失败在 commands 文件（不假报成功）；新增 `context-handler.test.ts` “M5: retains the marker and soft work after native append failure, then retries without duplicating history”：真实 handler 仍返回已呈现摘要，pending marker 与 soft 保留，恢复重试清除且不重复历史；busy／required heuristic／optional reasoning/stats 复用 `pending-recovery-ack.test.ts` R12/R15/R16；manager 层 already-current/throw 仅作补充，不当整链。gw-marker-03 |
| M6 分支导航 A→B→A | 新增 commands 文件 “M6: navigates A → B → A after publication without mixing branch tails or trimming beyond the shared coverage”：真实命令 publication→context，branch 用合成 getBranch／native append test double，SDK 行为约束用 structuredClone 的 event 消息；A/B 共享覆盖前缀与首个保留条目、仅未压缩尾部分叉；B 暖调用不采用不推进 durablePrefix，flush 在 B 采用只留正确 B 尾、marker 清一次，回 A 只含 A 尾。**不宣称任意早期 off-branch summary 复用或真实 SDK SessionManager 重建已测**。gw-manual-07 |
| M7 clone 不继承手动强制意图 | 复用 `pending-recovery-factory.test.ts` R18（late ops-only clone 只失效目标 prepared）与 `clone-inheritance.test.ts`（migrated marker 仅事务提交后发信号；m0/m1 cache 字段全新使首 pass hard-materialize）。合法 clone first_render HARD≠继承手动强制意图；无 W1/schema，无需新增持久 force 测试（gw-pi-full-04 内复跑） |

### 最终回执（G1 旧 final 系列未动）

| 检查 | 结果 | 证据（默认 logs/，另注运行根） |
|---|---|---|
| 命令→context 回归（M1–M3、M4 重复、M5 producer、M6） | 5 pass／0 fail | gw-manual-07 |
| M4 更近范围竞争／M5 native append 失败 | 2 pass／0 fail | gw-marker-03 |
| Pi package cwd 执行 `bun test --parallel --timeout 30000`（对应包 `test` 脚本的测试参数；冻结依赖安装单独完成） | 1515 pass／3 既有 child 入口 skip／0 fail（136 文件） | gw-pi-full-04 |
| lint（LF 隔离胶囊） | exit 0（14 warnings／1 info，非无诊断） | gw-lint-03 |
| biome format（Pi package cwd） | 仅 2 个测试文件需 format，通过 | gw-format-03 |
| 固定 C1 typecheck | exit 0 | gw-c1-typecheck-03 |
| 源码／夹具完整性 | `verify-gw-source.mjs` → `gw-source-integrity.json` PASS：12 文件主仓／LF 各自 hash 与 manifest 吻合、归一化换行后内容一致；`index.ts`／`context-handler.ts` 与 G1 final hash 相同；`ctx-wrapup.ts` 对 HEAD 仅成功提示替换；8 tgz＋固定 C1 8 包 version/resolved/integrity 一致；主仓 3 manifest／lock 无 diff | 运行根 gw-source-integrity.json |
| 源码胶囊覆盖 | LF 胶囊 `gw-source-check-lf`；`gw-source-check-final-manifest.json` 仍 12 个任务文件（内容已随本轮刷新）；**不是 G2 候选** | 运行根 gw-source-check-lf |

失败与中间迭代保留（不删；错误入口不写成产品修复）：

- gw-manual-01/02：原 fixture 只有一个 tool arc、无可执行安全边界（后补合成 user 尾部解决）。
- gw-manual-03：command ctx 缺公开 `ui.setStatus`，发布回调未完成（fixture 补齐）。
- gw-manual-05：fixture 误假设 marker.firstKept 已解析——现有命令 helper 合法留 null，context 按 ordinal 重推导；未改产品。
- gw-marker-01：M5 断言错把 seed content 当实际 p1；改为验证实际呈现的 Compacted 标题。
- gw-lint-01：新 test 格式／导入排序问题（已修）。
- gw-format-02：仓库 root 无 biome binary；改以 Pi package cwd 运行（gw-format-03 通过），无依赖变更。
- gw-pi-full-01：误用仓根串行 src 入口＝1483/3/14（多文件 message_index 维护计数残留），非既定包入口。
- gw-pi-full-02：按既定入口 1511/3/1，唯一 child 测试在同时冷安装 955 依赖时超自身 5s timeout；未改源码、未放宽 timeout，独占重跑全绿。
- 中间通过记录（被最终系列覆盖，保留溯源）：gw-manual-04/06、gw-marker-02、gw-pi-full-03、gw-lint-02、gw-c1-typecheck-02、主仓 `git diff --check` 无错误。

lint 口径：仅修新 test 格式（2 个测试文件），未批量改主仓 CRLF 基线。**GW 源码 Gate 已收口（2026-10-06，M1–M7 映射＋最终全量／lint／typecheck／format／完整性回执）**：收口时（GW 收口时点）：G2 制品准入（clean archive、正常装配、生产审计）、G3 现役、G4 真实缓存均未完成；无候选制品，未 commit／tag／push／部署——其中 G2 制品准入与 freeze 本地提交已于同日稍后完成（见「G2 执行记录」节），G3／G4 仍未授权。

## G2 准入核对与验收准备（2026-10-06 freeze 前历史快照，general-purpose 受委派；当时未造候选——正式执行与收口见后文「G2 执行记录」节）

委派与边界（本节为 freeze 前快照，保留历史口径，不回写为当时已通过；正式执行结果见「G2 执行记录」节）：用户将 G2 候选制品构建与验收委派本页维护方；本轮先后做准入核对（入口、副作用、冻结输入、旧绑定排查）与 freeze 前文档更新，未 build／pack／装配，未改产品代码／测试／manifest／lock／Gate。freeze 前快照状态（2026-10-06）：**本地提交与 G2 执行已获用户授权；入口核对已完成；候选版本已定 `0.44.3-uika.4`，manifest／lock 已同步，新 Run 前置验证全过——尚未 commit／造包**。主 Agent 已完成 manifest＋`private-package-metadata.test.ts` 的 `.4` 更新，固定 Bun `install --lockfile-only --ignore-scripts` 将 `bun.lock` workspace `.2`→`.4`（仅 1 行，依赖 graph 不变；frozen install 无变化）；新 Run `D:/Pi/Package-Lab/runs/mc-g2-0.44.3-uika.4-20261006-1843` 前置验证：`freeze-pi-full-01` 1515 pass／3 既有 skip／0 fail（82432 expect）、`freeze-lock-01`／`freeze-install-01` exit 0（`run.mjs` 由主 Agent 基于 D2 运行器编写并清理 `NODE_ENV`／测试变量）。固定 commit 待主 Agent 给出后 general-purpose 开始正式构建；包级行为夹具由主 Agent 实现并与构建链并行推进（见⑥）。工作树相对 `f1bd6f8e` 的 D2／GW 源码／测试／文档改动（含 3 个产品文件）待主 Agent 本地提交；pi-plugin README 要求 independent archive of a clean source commit 再 `npm pack --ignore-scripts`，现有 `source-check`／`gw-source-check-lf` 胶囊是 tracked base＋overlay 的验证副本，不能作候选来源，也不以临时 commit／commit-tree／临时 index 伪装满足（不改 Gate 准入条件）。

最小验收项目与已有入口——上一轮完整链的参考实现均在 Run `C:/Users/admin/.pi/agent-lab/runs/pi-ecosystem-1.0.0-20261002-135004`（helpers／logs／capsules），其回执与断言硬绑定旧值（`e105fd6d`／`0.44.3-uika.2`／2722 归档文件／24 tar 文件／1487 pass 等），不能照搬，须按新候选值重制：

| # | 验收项 | 已有入口 | 绑定／缺口 |
|---|---|---|---|
| ① | clean archive | 上轮 `capsules/mc-archive-e105fd6d`＋`helpers/mc-archive-proof.cjs`（归档↔Git blob 逐文件、真 tgz 解包对照、无 symlink） | 输入待主 Agent freeze 提交（本地提交已授权，2026-10-06）；胶囊与断言绑定旧 commit／文件数，需按新值重制 |
| ② | 固定工具／冻结依赖 | Bun `1.4.2`＝上轮 `tools/bun-1.4.2/bun.exe`（仓 `scripts/check-bun.mjs` 只校验 engines 下限，精确版本靠固定工具路径）；npm `11.13.0`＝上轮 `tools/npm-11.13.0`，与本机 Node 24.16.0（`C:/Program Files/nodejs/node.exe`）自带 npm 同版本（D2 `sdk-c1-install-01` 已实证 `npm ci --ignore-scripts --no-audit --no-fund`）；冻结 C1 kit＝上轮 `artifacts/core-kit` 8 tgz＋install recipe（绑定核心 `b19ab2d0`／`1.0.0+uika.1`；D2 `prepare-sdk-host.mjs`＋`sdk-c1/source-kit.json` 已复用并核 hash 一致）；仓库 `bun.lock` workspace 版本已由主 Agent 以固定 Bun `install --lockfile-only --ignore-scripts` 同步 `.2`→`.4`（仅 1 行，依赖 graph 不变；此前“无 diff”指对 HEAD 而非版本一致），`freeze-lock-01`／`freeze-install-01` exit 0（frozen install 无变化） | 工具与 kit 在位可复用；仅待主 Agent freeze 提交，⑥夹具并行推进 |
| ③ | 仓库正常 build | `bun run --cwd packages/pi-plugin build`（check-bun→retina tsc→clean-dist→transformers-web→wasm 构建器→主三入口 splitting）；本轮已核既定入口与本地 shim 路径（wasm 构建器不下载模型） | **本轮未实际执行**：D2 `sdk-bundle-04` 只是源码 fixture 构建同口径入口，不证明仓库完整 build 通过；实际离线 build 能力待 G2 在①归档树内运行验证。**环境警戒**：Bun 构建期静态替换 `process.env.NODE_ENV`——`.2` 曾因 `NODE_ENV=test` 将 data-path 存储护栏折叠为 `if (true)`，`.3` 以 `env -u NODE_ENV` 重建修复（CHANGELOG＋`docs/research/2026-10-03-Record-G3-MC-uika3生产构建修复与定向复验.md`）；G2 全部构建／测试脚本不得继承 `NODE_ENV` 或测试标志（新 Run `run.mjs` 由主 Agent 清理） |
| ④ | 实际 tgz／files／external／native | 上轮 `mc-pack-1`：固定 npm `pack --ignore-scripts --json --pack-destination`（归档树 `packages/pi-plugin`，跳过 `prepublishOnly`）；检查器 `mc-archive-inventory`／`mc-c1-inventory`／`mc-wasm-metafile`／`mc-bundle-audit` | 命令模板可照搬；断言绑定旧 tar hash／文件数需重制 |
| ⑤ | 固定 C1 正常 npm 装配＋SDK 单实例身份 | 上轮 mc-kit recipe（`install/package.json` 相对 `file:` 9 tgz＋overrides `protobufjs 7.6.6`／`brace-expansion@^5.0.0 5.0.12`）→双位置 `npm ci --ignore-scripts`（`mc-install-a/b`）→`verify-mc-delivery.cjs`（装配树文件数、9 物理包、16 公共解析、锁一致） | recipe 版本字段／相对路径按新候选重制；delivery 校验依赖上轮 inputs 结构 |
| ⑥ | 真实包隔离离线行为 | 上轮 `helpers/mc-packed-import.mjs`（cwd＝装配树：packed 包 import、`onnxruntime-node`／`sharp` native 链接、default export 为函数、factory／storage／session 零副作用）——路径无关可复用，但仅为真实包装载／原生依赖／无副作用 smoke | 依上级 AGENTS「导入成功不能单独证明功能正确」，smoke 不等于 D2／GW 功能验收：**已定（主 Agent）G2 必须另有从实际 tgz 正常装配加载的最小离线行为验证**，覆盖本次变更核心正常与必要失败路径（当前会话软恢复不跨会话硬化、暖前缀不变、wrapup deferred／flush 分工）；行为夹具由主 Agent 实现、完成后交 general-purpose 执行；不改产品包加 test-only 导出、不拿源码 fixture 证据顶替；失败注入可行性由主 Agent 后续核定，不假定全部 R／M 都搬到包级；夹具未就绪前⑥无法收口 |
| ⑦ | 生产图审计 | 上轮 `npm audit --omit=dev --json` 于两装配树＋kit（`mc-audit-a/b/kit`）＋`mc-bundle-audit.mjs`（dist 内 12 个精确源包 advisory） | 属必要 G2 生产图验收中的 npm registry 依赖元数据查询：非离线环节，不使用现役凭据或真实数据，在已授权开发／构建／验收范围内，不另设 Provider 级审批门槛；如需 native lifecycle scripts，按上级 AGENTS 另行报告必要性／副作用并获授权，不沿用旧轮脚本授权 |

候选版本口径（已定，2026-10-06）：候选为 `0.44.3-uika.4`——`.3` 已在 `92964a1d` 完成生产构建并冻结打包（提交说明＋`docs/research/2026-10-03-Record-G3-MC-uika3生产构建修复与定向复验.md`），不复用，故 `.4` 为合理新候选；`.2`（`e105fd6d`）与 `.3` 为已发生历史证据，不把其 lint／build 结果当作 `.4` 的。`.4` 相对已验收源码的增量仅为版本 metadata 与文档（D2／GW 产品仍 3 文件，行为 diff 与 GW 不变）；`bun.lock` workspace 已同步 `.2`→`.4`（仅 1 行，依赖 graph 不变；frozen install 无变化，`freeze-lock-01`／`freeze-install-01` exit 0）。进度与授权细节只在本执行页维护；PATCH.md／pi-plugin README／CHANGELOG 只保留候选身份／行为差异／历史条目与本页指针。

未跟踪设计证据核对（2026-10-06，general-purpose）：`docs/research/2026-10-06-Record-Pi-MagicContext跨会话启动恢复与缓存断裂.md`（D2 根因调查＋advisor 评审＋公开 issue 对照）与 `docs/research/2026-10-06-Record-Pi缓存安全设计简审.md`（设计稿 advisor 简审）均属本次 D2／GW 设计证据；内容仅含元数据摘要与本机出处（Session 文件路径／条目 ID／usage 计数／日志行位／advisor 与 subagent 工具 Session ID／模型标识），未复制 Session 正文、Provider 响应或认证材料，可随本次任务按明确路径提交。spec 无“commit 未授权”类过时状态陈述（其 G4 canary 边界为合同条文，保留未改）。最终暂存范围由主 Agent 检查。

clean 提交后的执行序（全部既定入口，无新框架；新 Run `D:/Pi/Package-Lab/runs/mc-g2-0.44.3-uika.4-20261006-1843` 已就绪——`run.mjs` 清理 `NODE_ENV`／测试变量，前置验证 freeze-pi-full-01／freeze-lock-01／freeze-install-01 全过）：主 Agent clean commit → ①归档＋blob 对照 → 归档树 frozen install＋③build（环境不继承 `NODE_ENV`／测试标志）→ ④pack → ⑤kit＋双位置装配＋delivery → ⑥packed smoke（mc-packed-import）＋实际 tgz 装配加载的包级离线行为验证 → ⑦audit → 重制 mc-admission 型汇总回执（新 SHA／版本／文件数）。**顺序说明**：clean 提交＋版本固定后即可开始①–⑤与⑦构建链，与主 Agent 的包级行为夹具实现并行；夹具是⑥与 G2 整体收口的前置，不是 build 前置，不构成新增门槛。运行器／核对脚本属验收工具（非产品测试实现），届时在新 Run 内编写；⑥行为夹具属产品测试实现，归主 Agent。

## G2 执行记录（2026-10-06，已收口）

固定输入：clean commit `9983e4abfe4942bde592b5ed6b884db6017f3652`（tree `c302d074deb57713e7646513d6e10753e2a8817b`，develop，24 个本任务路径，提交后工作树净；回执 `freeze-source.json`）；`@uika0114/pi-magic-context@0.44.3-uika.4`；固定 Bun `1.4.2`／Node `24.16.0`／npm `11.13.0`；冻结 C1 八包 tgz（绑 `b19ab2d0`／`1.0.0+uika.1`，SRI 对 core-kit lock 逐一复核）。全部命令经 `Run/run.mjs`（清理 NODE_ENV／测试变量／凭据，隔离 HOME／AgentDir／SessionDir／XDG／temp，后期版本含 APPDATA／LOCALAPPDATA 隔离并入回执；日志 `wx` 不覆盖）。

| # | 结果 | 关键证据（Run 相对路径） |
|---|---|---|
| ① 归档↔blob | **PASS**：2760/2760 文件字节等于 Git blob、无缺失/多余/symlink，24 个 freeze 路径 hash 全符。事故：首档被系统 `core.autocrlf=true` 污染为 CRLF（2688 mismatch），弃用并以 `-c core.autocrlf=false -c core.eol=lf` 重制 | `proofs/archive-proof.json`、`archives/mc-9983e4ab-lf.tar` |
| ② frozen install＋build | **PASS**：955 包 85.6s；完整 build 链（check-bun→retina tsc→clean-dist→transformers-web→wasm 构建器→三入口 splitting）exit 0。NODE_ENV 警戒兑现：回执 nodeEnvUnset、dist 零 `process.env.NODE_ENV` 引用、无 `if(true)` 折叠、存储 env 为运行时查询 | `logs/capsule-install-02`、`logs/build-01` |
| ④ pack＋清单 | **PASS**：`npm pack --ignore-scripts --json`（跳过 prepublishOnly）；三入口/files 合规/无泄漏/无 test-only 导出/manifest 与 peer 口径正确 | `proofs/pack-check.json`、`packages/uika0114-pi-magic-context-0.44.3-uika.4.tgz`（sha256 `e5121e8c…496005`，24 文件） |
| ⑤ 双位置装配身份 | **PASS**：install-a（npm install，lock 落盘）／install-b（npm ci，同 recipe＋lock）；9 包 lock resolved/SRI 对真实 tgz 字节；MC `.4`＋SDK `1.0.0+uika.1`；24/24 安装字节＝tarball、零多余文件（非手替换胶囊）。终轮复验另存，初轮证据保留 | `logs/kit-install-a-01`、`logs/kit-install-b-01`、`proofs/install-identity.json`、`proofs/final-install-identity.json` |
| ⑥ 包级行为（双位置） | **PASS**：canonical `verify-packed.mjs`（sha `06b7c935…ae7b0`，三份同字节）于 install-a/b 各正式执行一次：11 mock 请求／3 公开命令／4 loader reload／2 session reload／networkAttempts 实测 0／0 extension 错误／正常退出；较新工具 token 总量 44,460（旧 read＋3 大新 grep，非旧单 tool 方案）；公开 flush 真实 SQLite writer-lock BUSY（5039/5037ms）失败保留重试后成功；合成 published marker deferred→flush 经真实 C1 native journal 恰一次、无重复采纳 | `packed-a-final-01.proof.json`、`packed-b-final-01.proof.json`＋logs 三件套 |
| ⑥ native（双位置） | **PASS**：canonical `verify-native.mjs`（sha `985ebeae…aae86`）于双位置执行：ONNX CPU InferenceSession＋本地 Identity 图推理 [1,2,3,4]；onnxruntime-web WASM 真实同图推理＋release（二进制为正常 npm 安装的 `ort-wasm-simd-threaded.wasm`，12,942,611 字节，proof 记路径/sha）；包内 `transformers-node-wasm.js` 为 JS shim 装载——**ONNX 二进制来自正常 npm 的 onnxruntime-web，非“JS 内嵌二进制”**；QuickJS singlefile 嵌入 WASM 为另一组件（eval 42＋dispose）；sharp 真实渲染并解码 2x2 | `native-a-final-01.proof.json`、`native-b-final-01.proof.json` |
| ⑦ 两层 audit | **PASS**：生产安装图 `npm audit --omit=dev` 双位置 0 漏洞（registry 元数据出站、隔离无凭据、非离线）；bundle 层——主 Agent 影子构建清单（22/22 输出字节等于已验 install-a dist，12 包精确版本，final 与 dev inventory 同 sha `b46b7585…4d5522b`）POST npm 公共 bulk advisory endpoint：HTTP 200、advisoryCount 0；补充而非替代安装图审计，非“无全部漏洞证明”。先前字符串扫描分类被 metafile 取代（`proofs/audit-coverage.json` 保留撤回记录） | `logs/audit-a-01`、`logs/audit-b-01`、`bundle-inventory-bundle-inventory-final-01/`、`bundled-audit-final-01.proof.json` |

smoke 证据定位：`smoke-a-02`／`smoke-b-01` 仅作 packed ESM import＋default export 形态＋sharp 渲染＋零副作用证据；其 ONNX Tensor 构造、WASM 枚举与硬编码网络计数不据以 PASS，已被 formal native 双位置证据取代。

局限性：本轮未运行实际 historian 子进程；手动 wrapup 的发布／回调与 R12 精确内部时序沿用 G1／GW 源码夹具证据；旧 C1／G1 源 fixture 非生产包；全量 1515/3/0 沿 freeze（freeze-pi-full-01）与 GW 轮，本轮未重跑全量。

失败／中断保留（不回写为绿，未清理）：`capsule-install-01`（工具超时杀进程树中断，冷缓存下载中，无 result.json；-02 复用其缓存完成）；`smoke-a-01`（smoke 脚本缺目录创建 bug，-02 修复后过）；`bundle-inventory-01/02`（误以为 Bun API write:false 阻止 outdir 写入，实际污染了 capsule 的**生成 dist**——无 Git 源码/tgz/install-a/b 变化、其后未 repack；capsule 工作 dist 不再作候选参考，候选＝tgz＋双安装，字节终核未变）；`-03`（CLI --metafile 须用 `=` 语法）、`-04`（多余 chunks 覆盖集失败）。dev 轮 `dev-packed-a-01`／`dev-native-a-01` 保留。

终核（全部通过；快照时点＝更新本验收文档前）：主仓 HEAD＝`9983e4ab`、status 0 项、对 freeze diff 为空（其后本页与 spec 指针的文档更新本身不涉制品来源，候选来源始终 `9983e4ab`）；原 tgz 与 kit 副本 sha 一致；`final-install-identity` 双位置 24/24；4 份 formal proof 的 harness sha 与当前文件实算值绑定复核；整体回执 `g2-final-receipt.json`（含 11 个 runner/夹具/核对脚本 sha256，round2/audit-coverage 等中间证据不覆盖）。主 Agent 侧另有独立终核回执 `main-final-verification.json`（`logs/main-final-02` 三件套，exit 0）：PASS——source `9983e4ab`、tgz sha `e5121e8c…496005`、双位置×9 锁包＋24 文件、4 formal proofs、11 helper hashes、22 JS／12 bundled 版本／advisory 0、`postFreezeProductChanges=0`（属对既有回执的独立复核，非行为测试重跑）；其首轮 `main-final-01` 因 GNU tar 将 `D:` 解释为远程地址而失败（终核夹具失败，非制品失败），日志保留。

## Gate 状态

| Gate | 状态 | 说明 |
|---|---|---|
| G0 D2 源码准入 | 已准入 | 2026-10-06 用户授权；实施 ref＝develop `f1bd6f8e` 工作树（未提交，D2 初始阶段口径；freeze 本地提交后为 `9983e4ab`）。 |
| G1 D2 源码／mock | **已通过（2026-10-06 按 final 系列收口）** | 分层证据（final）：① 源码完成并经只读核对（含终检删不可达 contention 分支）。② mock：final-pi-full 全量 1508 pass／3 既有辅助 skip／0 fail（135 文件，含 recovery／ack／factory／context／signal-peek 全部专项）；final-shared-callback 4/0。③ 公开 SDK `1.0.0`：source-typecheck-01／capsule-typecheck-01 过；lint 仅 LF 归一化胶囊内过（final-lint exit 0，14 warning／1 info；工作树 lint-01／capsule-lint-01 因基线 CRLF 失败，非本轮引入）；覆盖哈希 source-check-final-manifest.json。④ 固定 C1 SDK `1.0.0+uika.1`（Node 24.16.0）：final-c1-typecheck 过（隔离 LF 副本 `tsconfig.c1.json` 映射公开宿主 Pi/TUI 到固定 C1 包）；真实 SDK 行为验证 sdk-bundle-04＋sdk-c1-behavior-05 PASS（6 factories／5 合成请求／0 network，proof.json），scope 明示 "source fixture, fixed C1 real SDK/public lifecycle, offline synthetic Provider; not a release product or live install"。 |
| GW 手动合同收口 | **已通过（2026-10-06 按 gw- 系列收口，源码级）** | U1 按上游契约核定（deferred 采纳＋/ctx-flush 分工，不实施 W1）；U2／U3／U4 均已定。命令提示已修正（仅文案，未改发布／信号接线，无 W1／schema／新阻断／持久强制）；M1–M7 映射＋最终回执见「GW 轮验证记录」（gw-manual-07 5/0、gw-marker-03 2/0、gw-pi-full-04 1515/3/0、gw-lint-03、gw-c1-typecheck-03、gw-format-03、gw-source-integrity PASS）。**源码级收口不等于候选 ready／可部署**：G2 制品准入已于同日稍后通过（见下行 G2 行）。 |
| G2 隔离 SDK／候选制品 | **已通过（2026-10-06）** | 制品准入按「G2 执行记录」节与 Run `mc-g2-0.44.3-uika.4-20261006-1843` 的 `g2-final-receipt.json` 收口（固定 `9983e4ab`／`.4` 实际 tgz、双位置装配／包级行为／native／两层 audit；详细身份、口径与局限性见该节）。D2 源码隔离部分历史证据见上行。**G2 过不授权 G3**：未装现役、未 reload／重启、未 push／tag／部署、无真实模型请求。 |
| G3 现役部署 | 未授权 | 须汇合 G1＋GW＋G2 后另获独立授权。 |
| G4 真实缓存 | 未授权 | 出站数据、费用与观测范围另行裁决。 |

分层口径：**源码完成 ≠ mock 通过 ≠ 公开 SDK 类型/lint 通过 ≠ C1 源码隔离通过 ≠ 候选制品就绪**；各层证据分别记录，不得互相冒充。

## 运行环境与过程修正

- 运行目录 `D:/Pi/Package-Lab/runs/mc-pending-recovery-20261006/`：`run.mjs` 按标签 spawn 固定 Bun `1.4.2`（或 Node 24.16.0，见 command.json）；每标签独立 HOME／USERPROFILE／`PI_CODING_AGENT_DIR`／`PI_CODING_AGENT_SESSION_DIR`／XDG 三项／`MAGIC_CONTEXT_STORAGE_DIR`，另设 `PI_SESSION_DIR` 指向同一 sessions 目录供夹具显式传参（不作为 SDK 标准 env 断言）；环境变量清洗 TOKEN／SECRET／PASSWORD／API_KEY／CREDENTIAL／`PI_*`／`MAGIC_CONTEXT_*`／`CORTEXKIT_*`／`SUBC_*`／`XDG_*`／`OMP_*`／`GIT_*`；`HF_HUB_OFFLINE=1`／`TRANSFORMERS_OFFLINE=1`。
- 工作树冻结安装（294 包）按当前本地锁解析为公开 SDK `1.0.0`；C1 侧独立：`sdk-c1-install-01` 以冻结 core-kit 8 个 tgz＋`npm ci --ignore-scripts --no-audit --no-fund` 装入 `sdk-c1/install`（122 包）；其后仅隔离夹具补 `sharp@0.35.4` 与 `ai-tokenizer@1.0.6`（避免 fallback），**主仓依赖不变**。
- C1 行为验证夹具：`sdk-entry.ts` 为增加 test-only 导出的源码 fixture，**非产品包**。最终构建 sdk-bundle-04：多入口 splitting（`src/subagent-entry.ts`／`src/historian-calibration-extension.ts` 等入口，`--external` 排除 SDK／onnxruntime／sharp／node:sqlite）输出至 `sdk-c1/install/fixture`；最终行为验证 sdk-c1-behavior-05 于 `sdk-c1/install` 运行 `verify-sdk.mjs`，proof PASS。过程迭代保留：sdk-bundle-01（初版 929 模块）、sdk-c1-behavior-01（缺 sharp）、-02（单入口缺 `__promiseAll`）、-03（缺 tokenizer 走 approximate，行为过但 prefixHash 与终版不同）、-04（完整依赖全过，被 -05 复跑覆盖）；均为夹具阶段错误，不据此改生产实现／构建。
- 完整性回执（2026-10-06 16:54）：运行根 `verify-final-source.mjs` → `final-source-integrity.json` PASS——10 个源码／测试文件主仓与胶囊 SHA256 均与 `source-check-final-manifest.json` 一致；sdk-c1/core 8 个 tgz hash 与 source-kit 一致；C1 安装最终 8 包（含 `pi-coding-agent@1.0.0+uika.1`）的 version/resolved/integrity 逐个与冻结原 kit 的 package-lock 一致且安装目录 package.json 版本相符；主仓 `bun.lock`／`package.json`／Pi manifest 无 diff。属源码／夹具完整性，不是 G2 生产包准入。
- lint 基线口径：`lint-01`（工作树）与 `capsule-lint-01`（首次归档）因基线文件含 CRLF 失败（非本轮引入）。`source-check` 胶囊：tracked base `f1bd6f8e`＋10 个本轮改动文件 overlay（SHA256 逐一一致，`source-check-manifest.json`，purpose 明示非候选制品／非干净 release tree）；`normalize-check-capsule.mjs` 仅对 203 个基线文件换行归一化（`source-check-lf-normalization.json` 前后哈希，"no product formatting change"），归一化后 capsule-lint-02 exit 0、capsule-typecheck-01 exit 0。不改主仓无关文件。
- 环境修正①（git 身份污染）：Package-Lab 自身是 Git 仓，早期合成 cwd 夹具误继承 `git:` 身份；run.mjs 将 TMP／TEMP 移至系统临时目录独立根并清理。
- 环境修正②（EBUSY 清理）：ack-01 两处 R12 因 Windows 句柄阻挡夹具清理 EBUSY；复用既有 `createTestTempDir`，无生产兼容代码。
- 环境修正③（pure-defer 基线）：context-01 旧“纯 defer 不 drain”测试实为首次激活；补“先 prepared／warm 再发布”基线后保留原断言。
- 失败现场保留（不回写为绿）：recovery-01（11/2）、ack-01（5/3）、context-01（131/2）、factory-01（0/4）、ack-03~06（R16 迭代）、factory-02（3/1，R18）、pi-full-01（1506/3/2，旧形状断言）、lint-01、capsule-lint-01、sdk-c1-behavior-01/-02（夹具）、sdk-c1-behavior-03（approximate tokenizer）。

## 现行说明同步落地（2026-10-06，随 G1 收口）

按本页预案完成，均为文档改动，不触代码／测试／依赖：

1. [PATCH.md](../../PATCH.md)：MC-05 改写为 D2 当前会话软恢复合同；新增 MC-11（局部批次完成回执）；候选边界补 D2 未提交增量说明；源码检查边界补 D2 证据口径（LF 胶囊边界、C1 行为验证 scope）。
2. [pi-plugin README](../../packages/pi-plugin/README.md)：fork 保留能力清单更新为当前会话软恢复＋完成回执；开发检查节补 D2 增量的 lint CRLF 基线与 LF 胶囊口径及入口指针。
3. [机制说明](../pi-runtime-mechanism.md)：源码基线注记补 D2 增量行为变化与执行文档入口，机制正文未重复结果表。
4. [设计稿](../specs/pi-pending-recovery-cache-safety.md)：页首状态与 §11 已做／未做更新为 G1 已收口；功能契约本体未改。

## 现行说明同步落地（2026-10-06，GW 实施轮启动）

均为文档改动，不触代码／测试／依赖：

1. [设计稿](../specs/pi-pending-recovery-cache-safety.md)：§1 摘要第 5 条改指 §7 已定合同（不再“独立裁决”）；§7／§8／§9.2／§11 的 GW 状态由“未改／仅静态核对”更新为“实施进行中”；页首状态同步。
2. [根 README](../../README.md)：命令表 `/ctx-wrapup` 行的旧无条件 next message 文案对齐 [commands.md](../../packages/docs/src/content/docs/reference/commands.md) 现行契约（下一 bust 采纳＋`/ctx-flush` 提示，简述＋引用；已正确的命令 reference 未改）。
3. [PATCH.md](../../PATCH.md)：待提交增量边界补 GW 第三产品文件（`commands/ctx-wrapup.ts` 仅文案）；旧候选 `.2` 口径与实际 manifest `.3` 的历史差异按原样保留，不做无关治理。
4. [pi-plugin README](../../packages/pi-plugin/README.md) 与[机制说明](../pi-runtime-mechanism.md)：增量指针补 GW 口径。
5. 本页：授权事实、GW 轮改动面、Gate 与剩余项状态更新。
6. 第二轮（同日，产品增量落地后）：本页新增「GW 轮验证记录」节并更新页首／授权／改动面／Gate／剩余项状态；[PATCH.md](../../PATCH.md) 将提示文案差异并入 MC-04（含 `ctx-wrapup-context.test.ts` 回归），不新建产品能力条；pi-plugin README 与机制说明的“进行中”口径改为“已落地、收口待 M 映射”；spec 页首／§7／§8／§9.2／§11 同步。
7. 第三轮（同日，GW 收口）：本页补 M1–M7 映射表、最终回执表（gw-manual-07／gw-marker-03／gw-pi-full-04／gw-lint-03／gw-format-03／gw-c1-typecheck-03／gw-source-integrity）与新失败迭代，GW Gate 改已通过（源码级）；[spec](../specs/pi-pending-recovery-cache-safety.md) §10 GW 行过时“待修正”文字及页首／§7／§9.2／§11 同步为已收口；pi-plugin README／机制说明指针同步。

## 维护约定与剩余项

- 剩余：① GW——已收口（源码级，2026-10-06）；② G2 候选制品——**已收口（2026-10-06，固定 `9983e4ab`／`.4`／tgz `e5121e8c…`，Run 回执 `g2-final-receipt.json`，见「G2 执行记录」节）**；③ G3 现役启用、G4 真实缓存——均需另行授权（未授权未执行，不签现役成功）；④ freeze 本地提交已完成（`9983e4ab`，不 push／tag／部署）。
- 本页＋本轮机器日志即本阶段证据载体，不另建 Record 或 Validation 索引。
- 不以导入成功、AST 断言或旧 PASS 代替行为回归；未运行或未通过的检查如实记录，不杜撰 PASS。
