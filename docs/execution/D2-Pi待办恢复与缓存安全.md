# D2：Pi 待办恢复与缓存安全首修

2026-10-06。本页是 D2 实施与验证状态的唯一入口：授权事实、R01–R22 结果映射与 G 系列状态在此维护。设计条款、不变量与情景定义以[设计稿](../specs/pi-pending-recovery-cache-safety.md)为准，不在此复制。代码与测试实现由主 Agent 负责；本页维护方（general-purpose）只做文档、状态与证据维护，不修改产品代码／测试／依赖。

**当前状态（2026-10-07 09:13 UTC）：G3 Magic Profile MC `.3→.4` 已完成切换，实际加载路径／入口hash、MC boot `.4`、固定C1 SDK `1.0.0+uika.1`、Web `0.9.3-uika.3`、既有storage与代表会话客户端协议恢复均已核实；启动静默期与后台首次tick已观察，无扩展／启动错误标记，待办／记忆／向量聚合及Session文件数保留。管理员启动解除权限阻塞，普通停止仍失败，身份复核后的精确 `/T /F` exit0；626与5632未动。按用户要求未备份；复用G1／GW／G2／限定条件G3.1，未重跑整套离线测试、未做G4或主动真实模型请求，不commit／push／tag。G3＝部署与无模型启动验收通过；真实缓存、全部浏览器交互与长期稳定性不据此签通过。详见「管理员接续部署结果」。**

## 授权事实与分工

- **最新覆盖授权（2026-10-07 接手 Prompt）**：仅 magic Profile 的 MC `.3→.4`；允许部署、正常停启，普通停止失败时仅可强制结束经当场身份复核的 Magic Web 树；用户明确**不做备份**，覆盖本页原备份步骤，不再申请备份许可。Web `0.9.3-uika.3`／SDK `1.0.0+uika.1` 与日常626不变；保留数据库、Session、pending与旧安装，不 commit／push／tag，不做 G4 或主动真实模型探针。验收失败可切回 `.3` 引用并恢复服务，禁止旧库覆盖当前数据。以下早期授权／计划按历史时点理解，冲突处以本条为准。
- 2026-10-06 用户授权实施 D2 部件：设计稿 §5（工厂撤除广域恢复、当前 Session `context` 路径软恢复、`ordinaryRecoveryPreparedBySession` prepared 生命周期含 off 失效与 clone 目标失效）与 §6.2–6.3（Pi 调用点接入既有 `onBatchComplete` 局部 ack，按义务区分消费）。
- 手动命令契约已按上游既定分工核定，U1–U4 结论见[设计稿 §7](../specs/pi-pending-recovery-cache-safety.md)（合同正文唯一处）；静态核对轮已完成。GW 实施授权见下条；不实施 W1、不新增 schema、不部署。
- 2026-10-06（同日稍后）用户授权 GW 按上游契约收口实施（主 Agent）：修正 `commands/ctx-wrapup.ts` 成功提示条件（仅文案，不改发布／信号接线）并补真实命令 callback→暖 context→flush／自然 bust 行为回归；explore 同步只读映射既有恢复／竞争／branch／clone 测试，结果用于 M 系列核对。不新增阻断或持久强制状态；不开新分支，不 commit／tag／push／部署，不造候选制品。新增证据以 `gw-` 前缀记录于同一运行目录，旧 final 系列不覆盖；验证数据与收口结果见「GW 轮验证记录」节。
- 分工：主 Agent＝全部产品代码与测试实现；general-purpose＝文档、R 映射与证据维护，另按下方 G2 委派承担既定构建验收与产物核查（验收方案与代码／测试实现仍归主 Agent）。general-purpose 可独立只读核验代码或执行授权范围内的离线验收，但先与主 Agent 协调，不与其正运行的测试重复。
- G2 委派与执行授权（2026-10-06）：用户将 G2 候选制品构建与验收交 general-purpose，入口核对已完成（见「G2 准入核对与验收准备」节）；随后用户明确**允许本地提交本次任务相关变更并继续 G2**（不 push／tag／部署／真实 Provider）。候选版本定为 `0.44.3-uika.4`；主 Agent 完成 manifest＋lock 同步与新 Run `D:/Pi/Package-Lab/runs/mc-g2-0.44.3-uika.4-20261006-1843` 前置验证后按授权执行 freeze 本地提交（9983e4ab，24 路径）并委派正式执行；包级行为/native 夹具（verify-packed.mjs／verify-native.mjs）与 bundle 清单采集脚本（collect-bundle-inventory.mjs／audit-bundled.mjs）由主 Agent 实现，general-purpose 负责 hash 核对、双位置正式执行与回执。全链已收口（固定 commit/tgz hash/Run 回执见「G2 执行记录」节），G2 已过；freeze 前文档轮未 build/pack/装配、未改 manifest/lock/Gate 的边界同样保留。
- G3 计划优先级（2026-10-07）：用户明确 G3 默认**优先热重载**（Pi-Web 进程保持运行，相关 MC 会话短暂协调静默后逐会话 reload；正常重启仅备选）。本次仅批准修计划与优先级：G3／G4 与离线跨版本验证均未授权未执行，未新增任何 PASS。详见「G3 现役部署执行计划」节。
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
| G3 现役部署 | **已部署；无模型启动验收通过（2026-10-07 09:13 UTC）** | 管理员接续后精确树强制停止exit0，两处引用改`.4`并用既有入口启动；PID210360实际MC入口／hash及boot`.4`、固定C1／Web身份、db/WAL/SHM owner、代表既有会话get_commands/get_state＋SSE connected通过。首次后台tick／git sweep为0新增／更新／淘汰／embedding／drain，关键聚合与Session文件数保留。未备份、未真实模型／G4，626／5632与旧安装保留；浏览器视觉与长期稳定性未验。 |
| G4 真实缓存 | 未授权 | 出站数据、费用与观测范围另行裁决；先决条件与最小序列见「G4 真实缓存验证执行计划」节。 |

分层口径：**源码完成 ≠ mock 通过 ≠ 公开 SDK 类型/lint 通过 ≠ C1 源码隔离通过 ≠ 候选制品就绪**；各层证据分别记录，不得互相冒充。

## G3 现役部署执行计划（本轮已授权停启路线；早期热重载计划保留作历史依据）

G1／GW／G2与限定条件G3.1沿用既有通过，本轮不重跑全套。最新部署授权与不备份要求见「授权事实与分工」首条；管理员启动及继续执行指令后，获准停启路线已完成部署与无模型启动验收。下方G3.0／G3.1、早期计划及08:48权限受阻记录保留历史依据，不覆盖后续部署结果。

### 管理员接续部署结果（2026-10-07 09:13 UTC）

- 用户以管理员重启维护端；09:05只读OpenProcess(PROCESS_TERMINATE)验证原树身份与终止权限，随后用户要求continue。09:08刷新busy=[]、storage只有191156持有、无新增任务子进程；候选hash／24文件再次匹配，空task schedules与无memory／commit向量backlog，未用旧快照签静默。
- 09:08:38普通`/PID104112 /T`仍exit128；重核后`/T /F` exit0。104112／191156及父启动器253916退出，loopback214释放，Windows资源占用db/WAL/SHM owners=[]。5632（LAN214／626）与112852（日常loopback626）保留。未备份、未拷库／清WAL／删数据。
- 仅更新`agent/settings.json`与`Start-PiMagic.ps1`的`$magicPackageRoot`至独立`.4`目录；既有Start-PiMagicWeb入口09:09:21启动，树71724→174688→210360，127.0.0.1:214归210360。Owner派生settings未覆回`.3`；旧`.3`目录保留。
- 实际Node load观测：PID210360加载新目录`dist/index.js`，MC=`0.44.3-uika.4`，入口SHA256=`07eebf65b19fe3306d6ce26a4caabce0daade39271d662d77d6547e1a67c27d6`与tgz安装字节吻合；MC boot日志09:10:38明确`.4`及原storage。Web仍`0.9.3-uika.3`，实际SDK两个物理root均固定C1`1.0.0+uika.1`（不宣称运行对象单实例），未升级Web／SDK。仅本次进程启用只读Node加载路径观测，永久启动脚本未加入观测参数，下次标准启动不带。
- 认证／running／sessions接口200、busy=[]、140条Session摘要可列；代表既有会话经公开`get_commands`被恢复，6个MC命令已注册但**未执行**，get_state=running true／isStreaming false／isCompacting false／pendingMessageCount0；被动SSE observe=200、connected同sid／非流式。没有prompt、get_messages、真实模型请求或flush／wrapup／recomp探针，不保存正文／systemPrompt／凭据。只签代表客户端协议恢复，不冒充全部浏览器视觉／全部历史会话均加载。
- 09:12:37首个startup tick（120s静默后），09:12:42实际git sweep scanned1、inserted／updated／evicted／embedded／drained／backlogDrained均0。整段无启动／扩展错误标记，stderr0字节；后台功能未禁用。schema91、db文件ID、147个Session文件、pending17157、memory／memory_vectors3276均保留；实际db/WAL/SHM最终仅210360持有。宽口径90天git查询的30个未索引旧提交并非本次增量工作，按真实indexer水位复核候选1且缺失0；不虚报整机／全网络请求计数。
- **G3部署与无模型启动验收通过；G4未授权未执行**。本轮复用已过离线证据，无整套重跑、无commit／push／tag；真实缓存、全部浏览器交互及长期稳定性未验。无需回退；必要时仅切回保留`.3`的两处引用并恢复服务，不能旧库覆盖当前数据。
- 本机报告：`D:/Pi/Package-Lab/runs/mc-g3-live-deploy-20261007/resume-0907/2026-10-07-Record-Magic-Context-MagicProfile-uika4部署与启动验收.md`；同目录`preflight.json`、`stop-receipt.json`、`start-receipt.json`、`loaded-modules.jsonl`、`final-metadata.json`、`client-restore-091038.json`、`client-stream.json`、`git-incremental-readiness.json`；上层`storage-owners-resume-{pre,stopped,loaded,final}.json`。Operations只同步运行入口／聚合指针，未新增服务。

### 首次部署接手结果（2026-10-07 08:48 UTC，历史受阻；后续成功见上节）

- **结果：G3 BLOCKED（Windows终止权限）；未切换，現役仍`.3`。** `.4`已正常装配到 `C:/Users/admin/.pi/profiles/magic/packages/mc-0.44.3-uika.4-pi1-20261007/install`；原`.3`保留。MC 24/24文件等于已验tgz，SHA256=`e5121e8c7db8464c3142faf87189f0bb971c98f527f73865fdc99d717a496005`，recipe／锁逐字节复用G2 install-b，固定C1=`1.0.0+uika.1`。首轮默认npm缓存ENOTCACHED失败；复用G2现成缓存 `npm ci --ignore-scripts --no-audit --no-fund --offline`后exit0（非源码安装）。
- 当场重核专属记录、父子／创建时间、loopback214与MC boot PID：253916→104112→191156，实际MC日志`.3`；实际storage=`magic/data/cortexkit/magic-context/context.db`。Windows Restart Manager只读资源查询：db/WAL/SHM仅191156持有。08:47:07认证/running=200、busy=[]；无新增任务子进程；只读DB活跃compartment lease=0、dream queue/runs/ledger=0、非空task schedule=0、按现役registration计算缺memory/commit向量=0。此为现场快照，不冒充全部内存后台原子静默或未来零出站。
- 08:47:10普通`taskkill /PID 104112 /T` exit128；身份及子树再次复核后`/T /F`仍exit128，两个目标均**拒绝访问**。没有提权、绕过权限或扩大杀进程范围。08:47:19目标树与loopback214仍在；5632及日常626／112852保留。08:48:11再次认证/running=200、busy=[]。因此未改`agent/settings.json`及`Start-PiMagic.ps1`引用，未启动`.4`、未执行回退。
- **按最新用户要求未做备份**；不裸拷库、不清理WAL、不删数据库／Session／pending／旧安装；没有主动真实模型请求、G4、flush／wrapup／recomp探针、commit／push／tag，后台配置未临时或永久禁用。
- `.4`实际加载路径、runtime、SDK实际解析、启动后storage/扩展错误/客户端恢复均**未验**；磁盘装配与旧服务HTTP200不是新版本部署成功。接续须先具备目标终止权限，重新做现场核对；无需重做已过离线全套或再问已授权事项。
- 本机报告与证据：`D:/Pi/Package-Lab/runs/mc-g3-live-deploy-20261007/2026-10-07-Record-Magic-Context-MagicProfile部署受阻与候选装配.md`；同Run `candidate-identity.json`、`assembly-02.json`、`storage-owners-pre.json`、`db-metadata-pre.json`、`outbound-pre.json`、`data-before.json`、`idle-before-stop.json`、`stop-receipt.json`、`http-after-stop-denied.json`。报告另注明非中央旧配置的遗留embedding凭据回显风险，不保存值。

### G3.0 准入（只读核对，无需授权，无副作用）

| 核对项 | 要点 |
|---|---|
| 目标宿主／客户端与 Profile | 精确候选 Pi 实例、启动入口与父进程方式、受影响范围；`C:/Users/admin/.pi/agent` 仅是维护入口线索，不作已选目标 |
| 目录与版本事实 | 真实 AgentDir／SessionDir、MC 解析位置与当前版本、宿主 SDK 及启动入口（[README Installation](../../packages/pi-plugin/README.md)：不走 setup wizard／unpinned `@latest`） |
| 共享 storage 写者 | 同一 `context.db` 的全部读写者／后台任务（Pi／OMP／opencode 跨 harness 共库；XDG 隔离时 `MAGIC_CONTEXT_STORAGE_DIR` 必须单值传播；mixed-version 会阻塞迁移） |
| 历史口径隔离 | 旧 Record 与 `.2`／`.3` 制品不作现役事实或已核验回滚点；目标 SDK 与已验 C1 不同时不得套用 G2 通过、不擅自升级 |
| 回退可用性 | 是否存在可核验旧制品＋必要配置回退路径（仅“旧版本曾能启动”不充分） |

### G3.1 离线跨版本验证（**限定条件通过，2026-10-07**；热重载切换前置）

**验证通过且现场与验证条件一致才进入热重载；失败／证据不足先回报原因——正常重启仍是可另选、需覆盖相应停机影响的授权备选，跨版 reload 必须成功不构成所有 G3 路线的门槛。**

- 方法：按 G3.0 现场核对的旧版（预期 `.3`，以现场核对为准，旧 Record 不当现役事实）与 G2 `.4` 实际 tgz（身份见「G2 执行记录」），各自独立版本目录正常装配、匹配目标 SDK；单进程、多会话同项目；隔离 AgentDir／SessionDir／storage＋合成数据／mock Provider，禁止真实网络与凭据。
- 验证内容：旧→新逐会话 reload 后**真实加载身份**（非仅 import 成功／Reload 成功提示／插件页 Loaded）、D2 新行为、共享后台任务与 owner 交接、旧版回退可行性。**G2 只有同版 reload 证据，不能代替本项**（跨版本加载与共享后台交接未验收）。
- 已静态确认的依据①——SDK 会话 reload：固定 C1 `AgentSession.reload()` 依次 `session_shutdown`→invalidate 旧 runner→重读 settings／resources→新 runner→`session_start`，本身不 waitForIdle、不 abort 当前 run（`…/sdk-c1/install/node_modules/@earendil-works/pi-coding-agent/dist/core/agent-session.js:2902–2930`）；Web `/reload` 只作用当前 sid、不停 Web 进程（Web `hooks/useAgentSession.ts`→`lib/rpc-manager.ts` reload 分支）。
- 已静态确认的依据②——MC 共享 owner／后台收束：`.4@9983e4ab` 的 `packages/pi-plugin/src/dreamer/index.ts:191–219,250–270,475–510` 与 `packages/plugin/src/features/magic-context/pi-maintenance.ts` 用不带版本的进程级 globals，新旧 owner 可共享 timer／runManual 闭包（实现与 `.3@92964a1d` blob 相同，旧闭包存在本身非已证缺陷——验收看实际新行为与所有权交接，不要求旧函数必须消失）；`session_shutdown`（`packages/pi-plugin/src/index.ts:2735–2791`）为有限时后台 drain，SDK idle 或 reload 返回不单独证明后台交接完成。
- 证据生成时放独立 Run，不覆盖 G2；不借此新增真实 historian 子进程正例，也不给 G4 真实缓存加默认强制门槛。

#### 2026-10-07 现役继续核对（条件部署授权，尚未切换）

用户随后明确要求「继续核实，核实完可行则部署」，因此 MC `.3→.4` 现役切换已有条件授权。2026-10-07 08:21 UTC，用户对「在部署过程中正常停止并重启 magic Profile；网页短暂断开；停止前复查，若有新任务则暂停」明确回复「允许」。该授权包含正常停启，不含强杀、强行中断运行任务、Pi-Web／SDK 升级或 G4 真实 Provider 测试。

已按 local-secrets 的既定 `Invoke-WithEnv.ps1` 仅按名消费 `pi-web.env` 的 `PI_WEB_PASSWORD`，本机 214 的认证与 running 接口均 200；值、Authorization 派生值与 cookie 未输出或保存。08:00 UTC running 接口返回 9 个忙碌会话；其语义为运行／settled barrier／streaming／compacting／bash，并不覆盖 MC 独立后台。旧版没有无正文 all-loaded 列表、外部 maintenance 协议入口或原子 no-create reload；不将受支持的内部 pi.events 当成外部已发布 API。未经协调不能把轮询到零当作所有后台静默。

08:21:01.879409 UTC 同一只读 probe 实测认证／running 均 HTTP 200，`runningSessionIds=[]`，sessionListVersion=3030，exit 0。前台闲置不扩写为全部 MC 后台静默。当前已获正常重启许可；未改现役配置、未停止任务、未部署。

停机前只读核对发现：`Stop-PiMagicWeb.ps1` 按214端口及命令行身份准入后调用 taskkill /T；正常退出失败或默认8秒后仍存活时自动 /F，无仅正常退出开关。已交付 Web .3 的进程生命周期也有5秒强制终止回退。当前 DS 对目标命令行／可执行路径的查询不可读，且214另有第二监听进程，原停止脚本身份检查无法通过。没有跳过准入、扩大端口杀进程范围或运行强杀。认证与正常重启许可均已不再是阻塞；正在收束可用正常停止路径及剩余 G3.0 证据。

#### 2026-10-07 本轮执行记录

用户在读取本计划后要求开始执行，本轮范围为 G3.0 只读核对＋G3.1 离线跨版本验证，不含现役切换、真实 Provider、G4、commit／push／tag。独立 Run：`D:/Pi/Package-Lab/runs/mc-g3-cross-version-20261007-0707/`；完整报告 `Magic-Context-G3跨版本热重载与现场核对-2026-10-07.md`，G3.0／制品身份 JSON 与 proof 同目录。

- G3.0＝PARTIAL：已区分 magic Profile（214）、普通 Profile（626）及旧 Lab 实例；DS 进程树独立。配置指向的旧 `.3` 安装与 tgz 24/24 文件一致。内存实际装载身份、实际 storage override、全部共享库写者和后台静默仍未证，不签现役准入。
- G3.1＝PASS（固定 C1、合成数据、后台静默）：复用旧 `.3`／新 `.4` 独立正常 npm 安装，两边与各自 tgz 24/24 字节一致。公开 settings＋session.reload 完成同一进程多会话旧→新混驻→全新→回退旧版，loader 入口/hash、D2 暖前缀与待办保留、显式 flush 兑现均核实。
- `cross-version-behavior-02.proof.json`：Dreamer 关闭，完整往返；`cross-version-owner-final-01.proof.json`：Dreamer 注册开启、所有 task schedule 为空，真实 timer/owner/generation 交接，真实启动静默期，活跃阶段公开 probe blockers=[]，最终卸空后 registry/inFlight/ledger active/loader 扩展数均为 0，事件监听正常退订。两组各 9 次合成请求、0 网络尝试、0 扩展错误、exit 0；不证明有在途 Dreamer 子任务的 drain/cancel 或服务端缓存命中。
- 中间 owner-01/02 quiet 等待不足、owner-03 缺 UI context、owner-04 卸空后错误要求 responder 均为夹具问题，失败与超时保留；临时分面测试取消，不计通过。最终保持 DS 300 秒上限并完成同进程完整往返，未改产品计时器或借重启绕过。
- 只新增隔离 Run 脚本/证据并更新本 execution，产品代码、现役配置与 G2 制品未改变。G3.2 仍须明确现场范围；G4 仍独立待授权。

### G3.2 授权（一次范围明确的确认，缺项不开始）

目标对象与影响面、可接受静默窗口长度（会话级协调静默，不预设关宿主）、切换方式（**默认逐会话热重载；正常重启为可另选备选，重启范围／停机影响须明确纳入本次授权——原授权未含才补充确认**）、执行者（须在受影响实例之外）、已核验回退方案（一次 G3 授权可包含已核验的条件回退，不要求已有授权再逐步审批）、必要验收项、出站边界（见 G3.3），形成一次确认后按既定流程连续执行。用户询问窗口≠同意停机；窗口／方式／实例／Profile 是本核对与授权的输入，不预填。

### G3.3 窗口前准备（含出站前置确认）

- 在独立版本目录按 owner 流程正常装配候选（不源码链接、不覆盖旧版本、不原位覆盖正在使用的包），核 G2 身份（引用「G2 执行记录」）；按 G3.1 结论核定获准维护入口与逐会话 reload 的范围／顺序；涉及现役安装／配置的动作必须已在 G3 授权内。
- **出站前置**（必须在任何 reload／启动之前完成，不作为切换后步骤）：G3 不含真实 Provider 探针（含自动 historian／dreamer／embedding 可能的请求）——reload／启动若会触发未授权出站，先纳入精确授权，或确认既有可用关闭方式并明确临时验收边界与恢复条件；不能一边任其请求一边写 G3 零请求。不新增通用门禁、budget 框架或永久禁用后台功能。
- **本轮不做备份**（最新用户明确要求覆盖原步骤）：不裸拷库、不清理 WAL、不删数据，不再请求备份许可；候选身份与只读聚合证据进入 Run，真实数据库／Session／凭据不复制进证据目录。

### G3.4 本轮切换（已授权停止／重启路线；跳过备份）

当场复核前台任务、实际 storage 与相关写者、后台出站条件、进程身份和创建时间 → 正常停止确认过的 Magic Web 树；仍失败时可按最新授权仅强制结束该树 → 确认目标退出、loopback214释放及写者收束 → **不做备份** → 仅更新 `agent/settings.json` 的 MC 引用与 `scripts/Start-PiMagic.ps1` 的 `$magicPackageRoot`（后者会重新生成派生 settings，只改前者会被覆回）→ 用既有 `Start-PiMagicWeb.ps1 --port 214 --hostname 127.0.0.1 --no-open` 启动并按 G3.5 核实际加载。保留 `.3` 安装；Web／SDK 不变，不按全部214监听、node／pwsh名称批量杀进程，保留5632、626及其他实例。出现未知共享写者、权限、身份或跨代迁移风险即报告；已授权动作不重复确认。

### G3.5 验收

逐会话确认**实际加载的新版本制品**（非仅磁盘包存在）与共享资源状态（后台任务所有权／交接、drain 实际收束——非仅 reload 返回）、宿主／扩展错误与资源状态、状态路径与既有数据保留、Web 仍在线、受影响客户端恢复；确认满足恢复条件后才恢复受影响入口正常接单。后台功能若因无请求授权而临时关闭，状态必须明示“**部分启用／待恢复**”，不声称完整现役启用。功能证据若仅隔离级则标注层级；无请求授权不在真实旧 Session 执行 `/ctx-wrapup`、`/ctx-flush`、`/ctx-recomp` 试功能；无法验证项标待验，不虚签 G3。

### G3.R 条件回退（非正常流程必执行项）

仅在验收失败或触发约定止损条件时执行：切回保留 `.3` 的 settings 与启动脚本引用，按本轮已授权停启范围恢复 Magic 服务；不删 pending、不以旧 DB 覆盖当前记忆／Session，不承诺反向 reload 自动清除所有 globals。无法安全回退则保留现场报告，不扩大停机或杀陌生进程；回退会恢复旧缺陷。G3 与 G4 分开记录。本次停机权限失败发生在引用切换之前，未执行回退。

## G4 真实缓存验证执行计划（未授权；独立授权，不并入 G3）

前置：G3 已完成且验证对象为 G3 部署的同一实际制品；G2 行为证据为隔离级，不冒充生产效果。**场景定位：优先独立合成 AgentDir／SessionDir／MC storage 加载 G3 同一实际制品——这是获准宿主上的合成场景，不证明既有生产会话命中；不得为隔离临时改写共用现役配置。**

### 授权输入（一次确认，缺项不开始）

实际 Provider／model／目标宿主；仅合成输入／新测试会话；允许出站与必要 usage 元数据范围；请求总量；时长／输出／费用上限及币种；自动重试／子进程／回退模型如何计入；停止条件。不自造小额金额或次数，不按 case／重启重置预算；凭据只经 local-secrets 既定入口引用，不读值。步骤数不冒充 API 调用配额：实际调用数须在基线、验证、再暖与已知重试全部计入后单独核定。

### 先决核查与最小序列

先核选定 Provider 的 cache eligibility、最小前缀、TTL 与 cache-read／write usage 字段语义；不支持或不暴露则记不可判定，不把缺失值当 0 或 PASS。序列串行执行，控制条件固定（同模型／工具 schema／系统提示／TTL）；切换或 flush 本身的预期缓存失效不记成 D2 缺陷。序列前提：低压力、TTL 未到、无 system／tool／model 等独立 bust；待办选择保护窗外可合法回收的旧合成项并留足新尾部——**受保护 no-op 是合法结果，不能写成 flush 即必须回收**：

| 步 | 动作 | 判定 |
|---|---|---|
| 1 | A 会话建立可缓存稳定前缀并建立暖基线 | 按已确认 Provider 字段语义观察到受测前缀的实际 cache-read；未建立暖基线则停止比较、记不可判定，不补发到绿 |
| 2 | 对 A 登记普通待办（仅合成数据、正常公开路径） | 待办登记成功且响应正常 |
| 3 | 同宿主 B 初始化／资源加载或获准 reload 后 A 继续 | 受测原**已服务前缀**的缓存读表现与基线可比；A 前缀未因普通恢复变动 |
| 4 | 观察待办仍 deferred 且响应正常 | 无伪采纳／无越级；缓存读出现 0／下降但证据不足时不直接归因 D2，也不能仅 hash 不变就 PASS |
| 5 | 仅在测试 A 会话内执行获准 `/ctx-flush`，随后实际发下一条合成请求 | 验证合法物化、待办兑现（恰一次），并按既定预算观测再暖恢复 |

故障注入／失败重试覆盖引用 G2 隔离证据，本轮不在现役造故障或演练锁争用；不得人为锁现役库或造生产故障。

### 判定、记账与边界

- 本地前缀 hash≠服务端命中：须以选定 Provider 实际 usage 元数据判定，不能凭延迟／费用下降证明；必要条件扰动或模型切换则结果不可比，保留不确定性，不无限补发直到绿。
- 历史子进程限制原样保留（见「G2 执行记录」局限性）：真实 `/ctx-wrapup`／historian 子进程不默认纳入核心缓存试验；若要补，另列授权项并把 two-pass／重试／回退费用纳入，否则不得宣称已验证；也不把它暗中设为新的 G3／G4 门槛。
- 每步按既定序列串行、累计总账；错误／超时／取消／消费或结果未知时停止新增探针（部署／探针操作边界，非产品请求阻断），先核已有结果，不自动重试未知付费请求；中断由窗口外执行者按既有操作 ID 对账。
- 记录仅版本／hash、合成 case／session 标识、步骤／时间／必要 usage 数字、可知费用与未知项及局部结论；禁止保存真实请求／响应正文、凭据或旧 Session 内容。状态可标通过／失败／待授权／不可判定；新证据用独立 Run 保存，不覆盖 G2。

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

- 剩余：G1／GW／G2与限定条件G3.1已收口；G3现役`.4`部署及无模型启动验收已通过（见管理员接续结果），未做备份；G4真实缓存仍未授权未执行，全部浏览器交互和长期稳定性未验。无commit／push／tag，数据库／Session／pending／旧安装保留。
- 本页＋本轮机器日志维护实际状态；本次按用户要求另存带 Magic-Context／主题／日期的本机报告（见接手结果），不新增 Validation 索引。
- 不以导入成功、AST 断言或旧 PASS 代替行为回归；未运行或未通过的检查如实记录，不杜撰 PASS。
