# Pi 待办恢复与缓存安全设计（草案）

- 日期：2026-10-06。
- 状态：**D2 部件已实施并通过 G1 源码验收（2026-10-06，R01–R22 全覆盖）；GW 已按上游契约收口（源码级）；G2 制品准入已收口（2026-10-06：固定 clean commit `9983e4ab`、实际 tgz `@uika0114/pi-magic-context@0.44.3-uika.4`、双位置正常装配／包级行为／native／两层 audit；状态与证据唯一入口：[D2 执行文档](../execution/D2-Pi待办恢复与缓存安全.md)「G2 执行记录」节）**；未部署，G3／G4 未授权。
- Owner：Magic Context；主要改动面为 Pi adapter。OMP 共用该适配器，不因此获得新的兼容验收声明。
- 问题证据、独立 advisor 评估及公开 issue 检索：[调查 Record](../research/2026-10-06-Record-Pi-MagicContext跨会话启动恢复与缓存断裂.md)。本文不复制会话、日志、usage 表或评审原文。
- 设计简审：[Advisor 简审 Record](../research/2026-10-06-Record-Pi缓存安全设计简审.md)，针对修订前版本。本轮吸收生命周期、局部 ack 和 Gate 意见；当前修订未再独立复审。
- 治理边界：[FORK.md](../../FORK.md)、[PATCH.md](../../PATCH.md)、[Pi candidate README](../../packages/pi-plugin/README.md)。设计不提前改写现行差异登记或命令承诺。

## 1. 方案摘要

采用调查中的 **D2** 作为推荐首修：

1. 撤销工厂／运行注册阶段对所有待办会话的恢复循环；包括普通 pending ops 的硬恢复，以及 native marker 的全会话软 re-arm。
2. 仅在真实当前 Session 的 `context` 路径，恢复适用的 **deferred 工作信号**。恢复不是执行、不是刷新前缀，更不是 `/ctx-flush`。
3. 在同一套易失信号的生命周期内，完成一次当前 Session 的恢复检查；读取失败、维护拒绝或 compaction-off 不记为已检查。清理／失效后可重新检查，不每次普通 pass 无条件重-arm。
4. 复用共享操作的现有 `onBatchComplete` 回调，区分 **批次已提交** 与 **消息发生 mutation**；以真实必要阶段的完成回执消费信号。
5. 手动 `/ctx-wrapup` 的采纳时机、跨重建和 clone 合同按上游既定契约执行（deferred 采纳＋`/ctx-flush` 分工，见 §7），不另设独立裁决；不再用普通队列存在来替它伪造强制意图。

**不改 Provider、缓存 TTL、压力阈值、SDK factory cache 或共享调度器的通用策略；第一阶段不新增数据库 schema、定时器、自动请求或后台重试服务。**

## 2. 基线与适用范围

### 2.1 双基线核对

本轮检出的源码基线是 `develop` 的 `f1bd6f8e0c3085bb774b48a9ccf92e0278dd0bb1`。现有[机制说明](../pi-runtime-mechanism.md)则明确绑定 Pi 发布支线 `92964a1d8f111af00f59bedbd25cfdcf2e0da71f`，不是当前工作树的无条件说明。

本轮用 Git blob ID 只读核对以下七个文件：两提交中的文件内容均相同。因此，下文涉及的错误恢复循环、软硬信号、操作回执和 clone 机制可以在这两份源码中交叉定位：

| 文件 | 定位职责 |
|---|---|
| `packages/pi-plugin/src/index.ts` | 工厂恢复、生命周期、现有合法 hard 信号 |
| `packages/pi-plugin/src/context-handler.ts` | 当前 Session、调度／ride、软信号、管线与清理 |
| `packages/pi-plugin/src/commands/ctx-wrapup.ts` | 手动发布及用户文案 |
| `packages/pi-plugin/src/commands/ctx-flush.ts` | 显式强制命令 |
| `packages/pi-plugin/src/clone-inheritance.ts` | 目标 Session 的继承 |
| `packages/plugin/src/features/magic-context/storage-ops.ts` | 持久队列与轻量深度读取 |
| `packages/plugin/src/hooks/magic-context/apply-operations.ts` | pending batch 事务与完成回调 |

复核命令示例；其余文件替换 Git 对象路径即可，不需 checkout：

```bash
git -C 'D:/Pi/Extensions/magic-context' rev-parse 'f1bd6f8e0c3085bb774b48a9ccf92e0278dd0bb1:packages/pi-plugin/src/context-handler.ts'
git -C 'D:/Pi/Extensions/magic-context' rev-parse '92964a1d8f111af00f59bedbd25cfdcf2e0da71f:packages/pi-plugin/src/context-handler.ts'
```

这不是完整源码树等价、安装制品等价或现役 SDK 验收。实施前必须明确目标分支／提交并重新核对；不在旧维护线改完就直接向现役安装。源检查和制品验证继续遵守 Owner 的固定 Pi `1.0.0`／C1 `1.0.0+uika.1` 边界。

### 2.2 已知事实与未证明部分

- 已定位：普通持久 pending ops 被工厂恢复成硬物化信号，能够越过暖缓存 `defer`。
- 日志时序、实际历史 mutation 与 usage 骤降支持该机制；每次页面／API／其他会话的具体触发来源未逐次归因。
- SDK 可以复用同一模块的 factory 并重新执行注册；它不负责回滚插件自己的模块级副作用。本文不把 factory cache 判为 SDK 缺陷。
- 公开检索未找到覆盖整条目标链路的现成修复。相关 issue 只用于设计类比与回归线索；公开发布版本的祖先关系不证明本地 Fork 保留／回移了相应行为。
- `explicitFlush` 是当前 ride 标签，也可能来自合法的 deferred materialization；它不是用户命令来源审计记录。

## 3. 目标、不变量与非目标

### 3.1 必须成立的不变量

**I1 — 普通恢复不提升变更权限。** 暖基线、低压力、`scheduler=defer` 且没有其他合法 bust 原因时，恢复普通待办不得新建 hard 信号、清理旧 reasoning／工具或推进回收水位。

**I2 — 隔离当前 Session。** 初始化 B、重复 factory、无 Session 的模型／Skills 资源读取，不得 signal、重置恢复状态或消费 A 的待办。

**I3 — 恢复可重试但不自行运行工作。** 不为失败添加定时器、Provider 调用或新会话；下一次已获准的当前 Session context 可继续恢复。不能把未知读取结果当作空队列。

**I4 — 持久工作不因易失状态清理而丢失。** 关闭、切换、LRU 淘汰或重建只清相应内存状态，不删除 pending ops、compartments、marker 或原始 Session。

**I5 — 资格、提交、可见性是不同事实。** 允许 mutation 不代表执行成功；批次已提交不代表所有受保护项已清空；摘要发布不代表已进入本轮模型上下文。

**I6 — 前缀与裁剪配对。** 原文裁剪依据本轮实际服务的 `m[0]/m[1]` 覆盖，而非数据库最新 head；争用时沿用既有安全回放／拒绝机制。

**I7 — 合法强制行为不退化。** `/ctx-flush`、真实 system/model 身份变化、stable-ID cutover 等既有有依据的 hard 路径保留；普通恢复不覆盖或清掉这些信号。

### 3.2 明确不做

- 不仅将全会话硬恢复改成“当前会话硬恢复”：这是 D1 的残余缺陷。
- 不用 process-once latch 掩盖第二次工厂副作用。
- 不清空队列、缓存、历史或数据库，不通过重启／延长 TTL 代替修复。
- 不仅修某一条 Pi Web API，不引入新的 Web 协调器、宿主私有导入或跨 Extension 可写状态。
- 不承诺所有待办在有限墙钟时间内清空，也不承诺修掉所有缓存 miss。
- 不把本次设计扩展成整个 factory 的纯化审计；这里约束的是会话恢复副作用，其余启动工作仍由原 Owner 规则管理。

## 4. 状态与授权模型

| 对象 | 持久性／作用域 | 含义 |
|---|---|---|
| `pending_ops` | 现有持久队列；按既有 Session 存储归属访问 | 尚有普通待办，不含显式 force 意图 |
| pending Pi marker | 现有持久状态 | native compaction 协调义务，不自动证明来自手动命令 |
| deferred materialization | 现有模块级、Session-keyed 易失信号 | 有适用工作，等待允许的处理机会 |
| deferred history refresh | 同上 | 有已发布／继承历史需受控呈现；ops-only 不凭空新增此信号 |
| hard materialization／refresh | 现有独立信号 | 有显式命令或已证实缓存／身份变化等依据 |
| 恢复检查标记 | **拟新增**、与软信号同生命周期的 Session-keyed 易失 Set | 本轮易失状态已检查／重建，不是工作已完成 |
| batch／projection receipt | 当次 pass 的局部事实 | 必要存储／呈现步骤已完成，不是服务端 cache hit |

存储继续使用现有 Session／harness 归属约定；不新增租户模型。Profile、项目、同库与同 Session 不是同一边界，不能凭 Profile 名称扩大或宣称隔离。

## 5. D2：当前 Session 的软恢复

### 5.1 工厂入口

在 `startPiMagicContextRuntime` 中移除两个广域循环：

- `getSessionsWithPendingOps(db)` → 全部 `signalPiPendingMaterialization(sid)`；
- `getSessionsWithPendingPiMarker(db)` → 全部 marker deferred re-arm。

Pi 入口移除不再使用的导入。共享核心的查询 API／历史数据不因 Pi 不再调用就删除；其他调用方的退役另行核验。

会话恢复相关代码在 factory 中只建立处理能力，不查询待办 Session 列表、不发 Session 恢复信号。`config.enabled=false` 的初始化也必须满足这一点。

### 5.2 恢复落点

在真实 `context` handler 内，已获得当前有效 Session ID、当前项目选项、有效 DB／分支入口，且原有维护／关闭／compaction 门禁允许后执行；位置在本 pass 采样 deferred signals、构造物化决策之前。

落实时先完成既有 `reconcilePiCompactionMode` 的模式转换处理，再检查当前 Session 的 prepared 状态；驱动本轮物化决策的信号采样必须反映转换清理和恢复后的状态。普通恢复不自行调用 off 清理、不新增 hard 清理动作，也不改写模式 journal。

- Session ID 使用当前 `ExtensionContext`／`resolveSessionId`，不从 `process.cwd()`、全库枚举或目录名推断。
- `session_start` 不作为唯一恢复入口：它可能被维护门禁拒绝，完整 runtime 也可能晚安装。
- 保留现有 `before_agent_start` 的当前 marker 软恢复，处理首次激活后新出现的 marker；保留 clone 的软信号接线。
- clone 按原机制完成继承后再观察目标状态；普通恢复不代替 clone，也不自行重读源 Session 文件。若迁移完成时目标已经做过恢复检查，使**目标**恢复检查失效或利用其适用软回调，覆盖 ops-only 继承。

### 5.3 检查标记与失效

建议在 `context-handler.ts` 使用独立的 `ordinaryRecoveryPreparedBySession` Set；这是拟新增内部名称，不是现有公开 API。

该标记与同模块的 deferred Sets 共生：同模块复用 factory 但软状态未丢失时，不必重新恢复；新的模块实例或已清理状态则从未检查开始。不要使用进程全局永久布尔值，也不要复用 Historian 恢复状态承载另一种义务。

- 仅当前有效 context 可以加入本 Session。
- 所需读取与软信号登记全部成功后才能加入；成功读到空队列／无 marker 也可加入。
- 维护拒绝、compaction-off、DB 不可用或 `getPendingOpsCount` 返回 `null`：不加入。
- 并入现有 `trackSessionForProject`／`clearContextHandlerSession` 的追踪与清理边界，包括切换、关闭和 LRU 淘汰，避免成为无界新缓存。
- **off 转换的既有清理点也必须失效 prepared。** 在现有 `clearPiCompactionOffInMemoryState(sessionId)` 删除该 Session 的易失信号时，同步删除其恢复检查标记；只补内存生命周期接线，不新增持久清理或改变原有 hard 清理规则。
- 不能只规定“off 不加入”：已有 prepared／soft 工作进入 off 后，若只清 soft 而保留 prepared，返回 on 会跳过应有的重建。on 后下一次获准 context 应可重新检查持久状态、仅恢复适用 soft；off 期间不重-arm。此反例由 R04 验证，尚非现役已证实丢工作。
- `clearContextHandlerSession` 清此标记但不得清持久队列。clone 迁移成功后的失效只针对目标。
- 已检查不是“队列永远为空”：正常 publication callback、当前 marker re-arm 与后续合法 ride 仍读取最新工作，不用该标记跳过它们。

### 5.4 恢复逻辑示意

以下是拟议逻辑，不是已实现函数；不增加新 SDK 入口：

```text
recoverOrdinaryWork(currentSession, effectiveOptions):
  若无真实 Session、原有维护／关闭门禁未通过：返回 blocked
  若 compaction-off：返回 blocked（prepared 失效由既有 off 清理入口负责）
  若当前模块已完成该 Session 的恢复检查：返回 already-prepared

  读取当前 Session 的 getPendingOpsCount
  若为 null：返回 retry（不是空队列）
  读取当前 Session 的现有 pending Pi marker 状态
  若读取抛错：返回 retry

  若 depth > 0：登记 deferred materialization
  若 marker 存在：沿现有软接线登记 history refresh + materialization
  不登记任何 hard 信号，不调用 /ctx-flush，不渲染／清理历史

  标记本 Session 的恢复检查已准备
  返回 prepared
```

ops-only 只恢复 materialization，不假定已有新摘要；marker 不在恢复阶段重新解析／实现一套 compaction 算法。读取失败沿现有诊断与安全上下文机制处理，不新造 fail-open／abort 策略。

## 6. 执行机会与完成回执

### 6.1 软信号不是即时 flush

保留当前 `canConsumeDeferredLate` 与 `hasReclaimRide` 的职责划分：

- 暖缓存低压力 `defer`：普通软工作留待处理，不因存在队列改写旧前缀。
- soft 工作可以在现有 execute／force 等准入条件下获得批处理机会；**execute 本身不等于无条件给所有回收 lane 发通行证**。
- 独立的真实 prefix bust，即使 scheduler 仍为 defer，也可按既有 ride 规则搭载工作。
- `TTL=never` 或持续响应、持续低压力且没有其他机会时，等待可以持续；pending age 不替代 idle TTL，不主动发请求创造机会。
- 受保护项继续留在持久队列，后来解除保护且遇到真正允许的 ride 时仍应可执行。不能为了清空它们每个 pass 重-arm 普通信号或放宽保护。

### 6.2 复用现有事务回执

实际共享入口是 [`apply-operations.ts`](../../packages/plugin/src/hooks/magic-context/apply-operations.ts) 的 `applyPendingOperations`：

- 返回 boolean 表达 `didMutateMessage`，不是事务完成。
- writer 准入前遇到 SQLite busy，可返回 `false` 且没有执行批次。
- 正常提交但没有 mutation，也可返回 `false`：例如受保护项或已处理项。
- 现有 `onBatchComplete` 在事务成功后调用，正常空／no-op 批次也有 diagnostics；准入 busy 的提前返回不调用它。

首选在 Pi 调用点接入该回调，只做局部赋值，不抛错或启动异步任务：

```text
pendingBatchCommitted = false
pendingOpsDidMutate = applyPendingOperations(
  既有参数与 onTagReduced,
  onBatchComplete = diagnostics => {
    pendingBatchCommitted = true
    保存本 pass 的必要 scalar diagnostics
  }
)
```

不改共享函数签名、不把 `false` 统一判成失败，也不把“函数没抛错”统一判成完成。共享测试验证此既有回调的实际契约；若目标制品不具备同等契约，先重查基线，不能加猜测式兜底。

**局部 batch ack 与 D2 同批。** 当前 Pi 调用点可在 pending-op 正常返回后直接标记阶段完成，也可在 heuristic 成功后单独消费 hard materialization；writer 准入 busy 的正常返回没有提供提交依据。修复仅以现有 `onBatchComplete` 约束这些 hard／deferred 消费点，R12–R15 覆盖忙碌、no-op 及阶段组合；不扩大为共享 API、调度器或统一协调器改造。

### 6.3 按义务消费，不能共用一个成功布尔值

| 义务 | 可以确认的最低事实 | 不足以确认 |
|---|---|---|
| pending materialization | batch 已提交；现行合同要求的 heuristic 阶段若安排执行，也已完成；更新由安全输出／回放状态携带 | mutation 资格、未抛错、`didMutate=false`、只完成 prefix preflight |
| history refresh | 本轮实际服务的成对前缀覆盖目标历史，必要回放状态成立 | 数据库最新 head、pending batch 提交、信号出现 |
| native marker | 现有 journal／system snapshot 等效检查成立，且对相应 blob 的 CAS-clear 成功；更新竞争时保留后续义务 | 仅追加 compaction entry、看到更新计数、清掉另一个新 blob |

具体调整：

1. Pi 的 pending-stage 成功标记来自 `onBatchComplete`，检查所有 hard／deferred 消费点，不能让 heuristic 单独成功掩盖 pending 写入未获准。
2. **授权与 ack 分开。** prefix-only 合法 bust 若已完成必要工作，ack 不应仅因 `canConsumeDeferredLate=false` 而留下一份已兑现的软工作；反过来，没有完成回执不能因被准许执行而 ack。
3. marker waiting／争用／等效失败继续走现有保留和 re-arm 路径；不能消费新 publication 对应的 marker。
4. required heuristic 失败保留适用 materialization 义务；受保护项没有全部执行不等于批次事务失败，更不等于可以清空队列。
5. 已成功的历史呈现不与 optional reasoning cleanup、诊断日志或统计写入绑定。reasoning persistence 失败按原机制回滚，不能为重试可选工作重复强制刷新已兑现摘要。
6. 不新增“全部步骤一个数据库事务”或统一信号协调器。若 fixture 暴露无法由现有 CAS／阶段回执表达的 publication 竞争，记录具体反例后另行收敛，不能静默吞掉新工作。

### 6.4 诊断边界

复用现有 scalar logger／observer，不增加通用事件体系或持久追踪库。恢复记录应能区分 `source=ordinary-session-recovery`、`mode=deferred`、当前 pending depth／marker 是否存在、`prepared|blocked|retry`；batch 记录区分 committed 与 didMutate，marker 记录相应等效／CAS 结果。沿用已有 Session 日志作用域，不枚举其他 Session、不记录正文或签名载荷。

只在实际恢复／失败及原有阶段诊断点记录，不在每次 already-prepared pass 重复输出；日志失败不成为工作完成的判定条件。沿用既有 ride 标签也可以，但不得再将 `explicitFlush` 标签直接解释成“用户执行了强制命令”。

## 7. 手动 `/ctx-wrapup`：上游既定契约与本轮边界

2026-10-06 上游契约核对（explore 调查＋主 Agent `git show` 复核）结论：**上游已有清晰契约，不需要另造私有策略；本稿前版把上游文档的无条件 next message 文案当成待裁决空白，属误判，已纠正。**静态核对轮（2026-10-06）未新增 M 集成回归、制品或真实请求；同日 GW 实施轮获授权展开：修正 Pi 成功提示（仅文案）并补真实命令 callback→暖 context→flush／自然 bust 行为回归，状态与证据以执行文档为准；同日已按 gw- 系列收口（源码级）。

### 7.1 上游契约（以固定上游 `8aa0c7bf`／0.44.3 为准）

- `packages/docs/src/content/docs/reference/commands.md:61–65`：wrapup 现在运行 historian 发布摘要，摘要 **“materializes on the next model message that busts context”**；同模型无自然 bust、想 very next message 采用则**先 `/ctx-flush`**；切换模型自身已有 bust；flush 也不是命令当下同步缩减上下文。
- 共享 `wrapup-orchestrator.test.ts:201–217` 断言提示 “If you want it applied on the very next message, run /ctx-flush first.” 及两个 deferred set；Pi `commands/ctx-wrapup.ts:484–488` 仅 `signalPiDeferredHistoryRefresh`／`signalPiDeferredMaterialization`；`context-handler.ts:5297–5306` 消费门禁保留；`ctx-wrapup.test.ts:622–659` 测试 marker 等待 next consuming pass；`context-handler.test.ts:5266–5290` 区分 wrapup deferred 与 flush hard。
- 无条件 next message 文案（README:303、Pi 命令:527）是上游文案遗漏，不是私有行为修改；该详细契约自命令初始提交 `a01c8281` 即存在（`0bf53f11` 接入 Pi deferred，`24c8f2fc` 仍写 “busting pass”）。匿名只读核验 2026-10-06 公开 master（`910cbc89`，Pi 0.45.0）仍相同；公开源码见 GitHub `cortexkit/magic-context` `8aa0c7bf` 同路径。
- 私有 `f1bd6f8e` 的 wrapup 差异仅 historianTwoPass；D2 未改这条发布接线。

W1（显式手动 next-message 强制意图）记录为**未采用的增强设想**：本轮不实施、不要求其 durable 设计，部署不以它为前置。

### 7.2 裁决状态（2026-10-06）

| 决策 | 结论 |
|---|---|
| U1 | **已按上游既定契约核定**：deferred 采纳＋`/ctx-flush` 分工是上游默认约定，按此执行；不实施 W1，不再让用户另选 W1／W2。 |
| U2 | 不引入 W1 则不新增此类 durable 强制状态，不以成本评估或实现它阻塞 D2／GW。用户条件性偏好保留为未来备注（若未来确需强制意图，低成本则保留、过重就不做）。现有摘要／普通 queue／marker 已持久化并由 D2 软恢复，但不构成跨重启强制 next-message 承诺，也不证明 flush 全部 hard 意图跨重启有保证（marker 仅边界／摘要／时间＋blob CAS：`storage-meta-persisted.ts:3103–3183`；自动／手动共用写入：`pi-historian-runner.ts:1503–1510`；`WrapupInProgressState` 是 finally 释放的租约；`clone-inheritance.ts:149` 仅 spread pending——非现成手动 force 开关，当前无需造）。 |
| U3 | **被拒绝的提案**（非实现中已有“原阻断”）：不新增因手动摘要／目标尚未生效而阻断模型请求的机制；问题按用户判断至多 P2，不得据此引入可致更严重不可用的阻断；不移除原有安全边界、不伪报已生效。 |
| U4 | clone 不自动继承手动强制意图；当前未引入该意图，普通待办／合格 marker 保持既有 clone 规则。 |

这里的“下一次”不是无条件越过门禁的成功承诺；采纳发生在实际模型上下文边界，不是多发一条消息或另开后台请求。`ctx.abort()` 也不作为零网络／零费用保证。

2026-10-06 用户已授权 **D2 软恢复、生命周期和局部 batch ack 先行实施，并做相应源码／mock 与必要的隔离 SDK 检查**；上表结论不阻断这些部件工作，也不授权实现 W1 的 durable metadata 或任何 schema。

**手动合同已按上游契约收口（2026-10-06，源码级）**：成功提示修正（仅文案）＋M1–M7 行为回归全绿，映射与完整性回执见执行文档；**不重新设计采纳时机、schema、阻断或持久强制框架**的边界全程遵守。源码级收口不等于整个候选 ready——可部署性仍由 G2 制品准入及后续 Gate 决定；收口未靠删除 guarding test 或只改文案伪报通过。

## 8. 预期改动面

| 文件／范围 | 拟议调整 |
|---|---|
| [`index.ts`](../../packages/pi-plugin/src/index.ts) | 移除两种全会话恢复；保留合法 hard 与当前 marker 接线；clone 完成后的目标恢复失效 |
| [`context-handler.ts`](../../packages/pi-plugin/src/context-handler.ts) | 当前 Session 软恢复、prepared 生命周期；接入 batch 回执；按必要阶段对齐 ack |
| [`clone-inheritance.ts`](../../packages/pi-plugin/src/clone-inheritance.ts)／既有调用接线 | 验证 ops-only、marker-only 与迟到继承；不另造继承算法 |
| `startup-rehydration-signals.test.ts` | 不再将全会话 hard re-arm 作为要保护的合同；检查实际入口无该副作用 |
| `startup-rehydration-context.test.ts` 及相关 Pi tests | 暖前缀／当前恢复／重试／合法兑现；旧 characterization 不冒充永久用户约定 |
| `apply-operations.test.ts` | 证明既有回调的提交／no-op／busy 区分；优先不改共享生产 API |
| `PATCH.md`、Pi README、机制说明 | 实现／裁决后才同步行为和精确基线；不在本设计轮提前改成“已修复” |
| [`/ctx-wrapup` 命令提示／回归](../../packages/pi-plugin/src/commands/ctx-wrapup.ts) | 按上游契约对齐成功提示（仅文案，已收口）与真实行为回归（M1–M7，gw- 系列全绿）；不引入 W1／durable metadata／clone 新合同，不改发布／信号接线 |

Pi-only 实现不通过修改共享 scheduler 绕开 `hasReclaimRide`。新增共享生产差异、schema 或 OMP 适配责任超出首修时，重新说明范围与验证，不默认为已授权。

## 9. 验证设计

### 9.1 Fixture 基线与观测方法

- 只用合成 messages、entry IDs、签名、compartments 和临时 DB；不读真实 Session、profile、凭据、运行库或 Provider 响应。
- 先完成一次冷物化，再完成稳定回放，构造真正已有 `m[0]/m[1]` 的暖 baseline。固定 System／模型／项目／预算身份、近期 response、明确 TTL 与低压力，避免首次渲染或 stable-ID cutover 假装恢复副作用。
- 比较此前服务过的前缀及旧历史的实际序列化内容；同时观察成对缓存、覆盖水位、reasoning／tool watermark、pending rows、软硬信号和完成回执。允许合法追加新尾部，不要求整轮请求文本相同。
- opaque thinking／text／tool signatures 使用合成值，断言非授权路径不更改；不把不可见签名载荷当作无内容。
- factory／SDK fixture 正常启用 MC，后台能力仅用明确 stub／隔离配置阻断真实 I/O；不能禁用整包让错误路径消失。
- SDK 级检查显式提供 mock model runtime、资源与 in-memory／临时 Session／settings；隔离 AgentDir、SessionDir、HOME／XDG，不能运行官方示例的默认 `prompt()` 路径。
- scalar logger／observer 只作为旁证；以实际前缀、持久状态和回调为主。SQLite busy 测试要证明未获 writer，不只让函数随意返回 `false`。

### 9.2 最小回归矩阵

| ID | 情景 | 必须观察到的结果 |
|---|---|---|
| R01 | 暖 A 有普通待办，初始化／重复初始化 B | A 无新 hard、旧前缀不变、回收水位不推进；factory 不改 A 的恢复标记 |
| R02 | B 有自己的待办，B 真正进入 context | 只为 B 恢复适用 soft；A 的队列／信号不变 |
| R03 | A 自身 resume／reload，仍有暖 Provider 条件 | 普通恢复不变 hard；低压力 defer 不提前改写历史 |
| R04 | enabled=false；首次 off；已有 prepared／soft 工作的 off→on 转换 | off 不恢复／不新标 prepared；既有 off 清理同步失效 prepared、不额外清队列；on 下一获准 context 可重查并仅软恢复 |
| R05 | session_start 被维护门禁拒绝，后来允许 context | 未伪记已恢复；只在获准的当前 context 重试 |
| R06 | 运行时晚安装／存储恢复后才有完整 handler | 当前持久待办不漏；不枚举其他 Session |
| R07 | depth=null、marker 读取失败，之后成功 | 保留未检查状态并重试；不当成空队列，不丢工作 |
| R08 | 同一暖状态反复 context | 不每 pass 重读完整队列／re-arm；现有 live publication 仍有效 |
| R09 | 最初队列为空，后来正常 ctx_reduce／publication 新增工作 | prepared 不冻结最新队列；后续合法 ride 能观察新增工作 |
| R10 | soft 待办遇到压力 execute／TTL idle／force | 现行准入允许时有真实 batch 回执、合法投影／回收；不凭 execute 标签宣称已兑现 |
| R11 | 受保护项使已提交批次 no-op，之后解除保护并出现独立合法 ride | 回调可确认事务，但队列仍保留；以后可执行，不强制越过保护 |
| R12 | writer 准入 busy；覆盖 heuristics disabled，以及 pending 未提交而 heuristic 随后成功 | callback 未发生；pending 对应的 hard／soft 不误消费，队列及该 pending 阶段表示未动；其他已完成义务独立 ack，争用解除后可重试 |
| R13 | 正常 no-op／空批次 | callback 发生，`didMutate=false` 不误判失败，不留下已完成工作的重复唤醒 |
| R14 | 真正 prefix-only bust，scheduler 仍 defer | 已完成工作按回执 ack；未呈现的 head／marker不 ack；下一轮不重复为旧工作 bust |
| R15 | required heuristic 抛错 | 保留对应 materialization 义务；不伪报成功 |
| R16 | optional reasoning persistence／统计失败 | 按原规则回滚／诊断；不重刷已经满足的 history／手动目标 |
| R17 | marker-only、ops-only、两者都有；journal／CAS／publication 竞争 | marker 不升 hard；覆盖和等效成立才清，更新竞争不吞新 marker |
| R18 | clone 已完成或迟到继承 | 只唤醒／失效目标；ops-only 不漏；源状态不被新会话消费 |
| R19 | /ctx-flush、system hash、stable-ID 与有证明的 variant cache 变化 | 合法 hard 仍成立；无证明的 variant 变化不新增 hard |
| R20 | TTL=never／持续低压力与近期响应 | 等待语义明确，不按队列年龄强制清理、不自动发模型请求 |
| R21 | SDK 缓存同一 factory；只读资源加载；注册失败／discard | 无 Session 时不恢复任何 Session，初始化失败也不遗留恢复副作用；对照真实 context 路径 |
| R22 | clear／switch／shutdown／LRU 淘汰后重新激活 | prepared 与软状态一并失效，可从持久状态恢复；没有 DB 清库 |

R04 必须走真实模式转换接线 `reconcilePiCompactionMode` → `clearPiCompactionOffInMemoryState`，不能在 fixture 中手工删 Set 冒充生命周期覆盖。先证明旧 prepared 随 soft 清理失效，再观察 on 后的恢复；模式转换本身若有既有合法 baseline bust，应独立归因，不把它误判为普通恢复越级。

失败场景要区分 pending 阶段未 mutation 与整轮没有任何合法变化；若独立前缀工作已完成，不错误要求它倒退。

手动合同另设 M 系列：实际 publication callback wiring、next-context 暖低压反例、publication 后重建、重复命令／较新目标竞争、失败保留、分支导航与 clone。预期结果按上游既定契约（deferred 采纳＋/ctx-flush 分工）判定；M1–M7 已完成映射并全绿（映射、分层边界与完整性回执见执行文档「GW 轮验证记录」：真实命令接线为 mock 级，SDK 行为复用 G1 分层证据，不宣称单一 SDK 全链路整合）。

## 10. Gate、交付与回滚

D2 部件开发与手动合同收口可并行；U1–U4 不是 D2 源码／mock 的前置条件。D2 的必要隔离 SDK 检查可在 G1 后先行，**整个候选须汇合 G1、GW 与 G2 的结果，才能进入 G3**。以下 Gate 不授权任何本轮实现或运行操作。

| Gate | 条件／产物 | 禁止混同 |
|---|---|---|
| G0 D2 源码准入 | 明确实施 ref、D2 恢复／生命周期及局部 ack 范围；重核源码来源与相关差异，取得对应源码授权 | 修订设计不是批准实现；无需先裁决手动合同，也不扩大到 W1 或 schema |
| G1 D2 源码／mock | 相关 Pi 与共享回调 tests、固定 Bun／SDK 的类型和 lint 检查；逐项给出 R01–R22 结果 | 导入成功、AST 断言或旧 PASS 不代替行为回归；部件 PASS 不代替手动合同 |
| GW 手动合同收口 | **已收口（2026-10-06，源码级）**：命令提示修正（仅文案）＋M1–M7 行为回归全绿＋完整性回执（证据入口：执行文档 gw- 系列） | 不新增 W1／durable／阻断工程（已遵守）；源码级收口不等于候选 ready／可部署——仍需 G2 制品准入及后续 Gate；不靠删测试或改文案伪报通过 |
| G2 隔离 SDK／候选制品 | **已收口（2026-10-06；当前状态与证据见[执行页](../execution/D2-Pi待办恢复与缓存安全.md)）**：合成多 Session／factory 路径；按 Owner 要求对 clean archive 造包、依赖／SDK／生产图检查；记录 G1 与 GW 的收口结果 | D2 隔离检查可前置，但不单独宣称候选 ready；开发树不代替实际包，mock 不证明 OMP／现役客户端；收口不授权 G3 |
| G3 现役部署 | G1、GW、G2 完成后，独立授权精确 Profile／package、影响面、已核验回滚点和验收 | 源码或部件隔离通过不授权安装、reload、重启或启用后台功能 |
| G4 真实缓存 | 另行确认出站数据、费用、请求／重试范围；优先合成场景，再看获准目标的必要元数据 | 前缀 byte-stability 不等于服务端命中；不追加未授权 canary |

D2 不改 schema：未来代码／制品回滚使用核验的上一制品，不清工作队列或恢复旧数据库快照覆盖新资料；应说明旧缺陷也会返回。未来任何 durable 强制意图字段（W1 已不采用；若重启该设想）必须另审 mixed-version／迁移和数据安全回滚，不套用 D2 的无 schema 假设。

上游贡献、PR、发布、push 和仓库可见性操作均不由本稿授权。私有维护称谓也不代替实时 GitHub 可见性核验。

## 11. 当前完成度

- 已做：写出设计；只读核对 Owner 基线、七个相关 Git blob、实际 pending 操作回调与 Pi 公开生命周期／消息合同；关联既有 Record；独立 advisor 简审修订前稿并吸收其意见；2026-10-06 用户授权并完成 D2 部件实施与 G1 收口（R01–R22 全覆盖，分层证据见执行文档）；同日 GW 收口（成功提示仅文案修正＋M1–M7 行为回归全绿＋完整性回执，源码级）；同日 G2 制品准入收口（固定 `9983e4ab`／`.4` 实际 tgz、双位置装配／行为／native／两层 audit，见执行文档「G2 执行记录」）。
- 未做：当前修订再独立复审；现役部署（G3）与真实缓存验收（G4）——均未授权。
- 最终目标：**普通恢复不破坏暖前缀，持久待办在允许的机会可兑现，失败不伪报完成，手动命令的时机独立且可解释。**
