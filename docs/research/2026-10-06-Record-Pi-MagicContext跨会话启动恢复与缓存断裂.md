# Pi / Magic Context：跨会话启动恢复与最近缓存断裂的调查、修复候选及独立评估

记录日期：2026-10-06。本文保留本次问题调查与方案评估，不代表修复已实现、已发布或已验收。

后续设计入口：[Pi 待办恢复与缓存安全设计（草案）](../specs/pi-pending-recovery-cache-safety.md)。设计稿按用户后续授权编写，保留手动合同未决项；不是本 Record 的已批准结论或修复验收。

## 范围与证据边界

- 用户指定调查的会话：`C:/Users/admin/.pi/profiles/magic/sessions/2026-10-05T07-58-45-324Z_01a10b12-844c-7065-a2ce-a58acaf99b42.jsonl`。
- 本次授权：记录问题，并由 advisor 独立评估现状与候选修法。仅新增／补充本 Record；不改实现、配置、运行库，不重启、reload 或发真实业务模型请求，不提交、不暂存。
- 本 Record 主体属于源码问题调查与设计评估，按 Fork 规则进入 `docs/research/`。运行材料仅保留必要元数据摘要与本机出处，不复制 Session 正文、Provider 响应、原始日志、认证材料或安装验收台账。
- 回滚本次文档变更：移除此新增 Record。实现修复、部署、真实请求验证及其回滚均不在本次授权内。
- 本次复核 Owner HEAD：`f1bd6f8e0c3085bb774b48a9ccf92e0278dd0bb1`，分支 `develop`；2026-10-06 13:09:07 +08:00 观测时工作树干净。下文源码行号均基于此提交。
- 现役安装产物位于 `C:/Users/admin/.pi/agent/local-packages/pi-ecosystem-1.0.0-uika1-web2-mc3-20261004/install/node_modules/`。Magic Context 包元数据为 `@uika0114/pi-magic-context@0.44.3-uika.3`，未提供 `gitHead`。已核对本文关键恢复／信号代码在安装产物中存在；不据此声称整个现役制品等于 Owner HEAD。

## 当前结论及置信边界

**已定位一个可以提前破坏暖缓存历史前缀的代码级缺陷：扩展工厂初始化扫描所有 Pi 待办会话，并将“队列存在”一律恢复成 `/ctx-flush` 使用的硬物化信号，不区分普通延迟待办与显式强制意图。**

已观察到目标会话在调度器选择 `defer` 时，仍进入 `explicitFlush` 回收路径并清除旧推理／工具历史；随后缓存命中降至 11,264 tokens。扩展加载、广域恢复与这些节点的时序，以及源码中硬信号的消费方式，相互支持上述机制；运行日志尚未为每次 signal 记录唯一调用来源。

但尚无“冻结其他条件，只改变该恢复入口”的完整复现，也没有修复回归或真实请求验收。具体是哪次页面、API、其他聊天或子 Agent 操作触发每次工厂初始化，未逐次归因。不能把上述结论扩展为所有低命中请求都只有这一原因。

另一项必须纠正的旧判断：**当前 `/ctx-wrapup` 发布后发的是 deferred 信号，并不是硬物化信号。** 早期私有补丁曾以硬信号实现“下一条消息兑现”，但这一历史合同不能直接当作当前实现事实。advisor 进一步检查了完整管线，找到了暖 baseline、低压力且无其他 HARD trigger 时 next-message 承诺不能保证的静态反例；尚未运行该 fixture。

**评审后的首修建议是 D2，不是原 D1**：取消工厂级全会话硬恢复，在真实当前会话的 context 激活路径可重试地恢复适用的软工作信号。普通恢复、手动 wrapup 合同、历史事故逐次归因分开验收。此为主 Session 与 advisor 的设计建议，**不是用户裁决、实现授权或修复完成**。

## 观测到的问题

### 使用量确实发生断崖，不只是 UI 展示

以下为指定 Session 的 assistant usage 元数据；时间为 UTC，落盘时间来自 JSONL 条目的 `timestamp`。

| 本轮 assistant 落盘时间 | 条目 ID | 上一 assistant 的 cacheRead | 本轮 cacheRead | 本轮 input |
|---|---|---:|---:|---:|
| 2026-10-06T03:38:23.127Z | `f8d4b4c9` | 69,248 | 11,264 | 50,474 |
| 2026-10-06T03:43:35.630Z | `69dd6e01` | 98,432 | 11,264 | 50,217 |
| 2026-10-06T03:46:10.069Z | `d1fba9bf` | 64,896 | 11,264 | 53,386 |
| 2026-10-06T03:52:02.121Z | `f7d25486` | 64,512 | 11,264 | 54,970 |
| 2026-10-06T03:58:25.031Z | `cf863ae0` | 68,992 | 11,264 | 59,140 |

其中 `69dd6e01` 的 `message.timestamp` 与前一 assistant 条目 `56fad4d9` 的落盘 `timestamp` 相差约 **217 ms**；不能仅以长时间闲置解释这次骤降。这是会话记录字段之间的时间差，不是 HTTP 抓包计时，也不声称提供了服务端缓存路由证明。

反例与区分：

- 本轮首个长间隔请求 `040a8318` 的消息时间字段距此前 assistant 落盘约 12 小时，cacheRead=0。这类长间隔冷请求应单列，不混入“全部都是跨会话恢复”的结论；本文不以字段时间差代替服务端 TTL 或其他冷缓存来源的证明。
- `explicitFlush` 标签不必然造成前缀实际变化。03:34:53 的一次该标签处理没有新 reasoning cleanup 日志，工具回收为 `mutated=false`，后续 `75f2d0be` 仍命中 65,664 tokens。判断需要同时看实际 mutation 与 usage。
- 11,264 是观测到的剩余命中量，尚未拿到 wire payload 的 token 级对齐；不把它精确认定为“只有 system prompt／工具定义”。

本机原始出处：上述授权 Session JSONL，相关区间为本次观测的文件行 1004–1081；重新核验应按条目 ID 定位，而非依赖可变化的行号。Provider/model 元数据为 `openai-codex` / `gpt-6-astra`，API 为 `openai-codex-responses`；未读取认证 profile。

### 日志显示 defer 被硬恢复信号越过

本机日志：`C:/Users/admin/.pi/profiles/magic/state/magic-context.log`。只筛选目标 Session ID 的调度／变更日志及关联的扩展加载、恢复计数行，不复制日志正文。

代表性节点：

| UTC 时间 | 日志位置 | 观察 |
|---|---|---|
| 03:26:19.711–03:26:21.385 | 153162–153215 | 新的扩展加载后恢复 276 个 Pi 待办会话；目标调度为 defer，但进入 explicitFlush；reasoning watermark 666→667，工具回收 `mutated=true`。 |
| 03:35:28.303–03:38:15.494 | 156168–157226 | 扩展再次加载／恢复 276 个待办会话；目标随后 defer，但发生 explicitFlush；watermark 667→678，工具回收 `mutated=true`；后续 `f8d4b4c9` 命中 11,264。 |
| 03:43:12.423–03:43:26.490 | 160043–160123 | 再次恢复后目标 defer；explicitFlush、reasoning watermark 678→705，工具回收 `mutated=true`；后续 `69dd6e01` 命中 11,264。 |
| 03:45:25.865–03:45:52.198 | 160828–161114 | 再次恢复后目标 defer；explicitFlush、watermark 705→711，工具回收 `mutated=true`；后续 `d1fba9bf` 命中 11,264。 |
| 03:50:41.935–03:51:51.100 | 162315–163123 | 期间多次加载／恢复 275–276 个待办会话；目标 defer，但发生 explicitFlush，watermark 711→717；工具回收为 `mutated=false`；后续 `f7d25486` 命中 11,264。 |
| 03:56:39.299–03:57:06.194 | 166113–166460 | 再次恢复 276 个待办会话；目标 defer，但发生 explicitFlush；本节点没有新 reasoning cleanup 日志，工具回收 `mutated=true`；后续 `cf863ae0` 命中 11,264。 |

部分处理里持久 pending ops 仍受保护／重新排队，没有全部兑现，但旧推理或工具回收已推进。故“pending ops 最终还在”不等于没有 cache-busting mutation。

日志里的 `explicitFlush` 是运行分支／ride reason，不等于用户执行了 `/ctx-flush`。前轮调查没有发现对应用户命令；这也不能替代逐次信号来源追踪。

## 源码责任链

```text
扩展工厂初始化（不是某个会话真正开始运行）
  → getSessionsWithPendingOps(db)：枚举当前 harness 的所有待办 Session ID
  → 对每个 ID 调 signalPiPendingMaterialization()
  → 同模块的 pendingMaterializationSessions 中出现硬信号
  → 目标会话下一次 context pass 读取该信号
  → 即使 scheduler=defer，也选择 explicitFlush / cache-busting 路径
  → pending ops、heuristics、旧 reasoning／工具回收有机会改写历史
  → 下一次请求可失去此前长前缀的缓存命中
```

关键源码指针：

1. **错误恢复入口**：[`packages/pi-plugin/src/index.ts`](../../packages/pi-plugin/src/index.ts)，扩展工厂内约 1348–1374 行。`getSessionsWithPendingOps(db)` 后直接对每个 `sid` 调 `signalPiPendingMaterialization(sid)`，只受工厂的 `compactionOff` 限制，没有当前 Session ID 约束。
2. **持久队列查询并不携带强制意图**：[`packages/plugin/src/features/magic-context/storage-ops.ts`](../../packages/plugin/src/features/magic-context/storage-ops.ts)，`queuePendingOp`、`getPendingOps`、`getSessionsWithPendingOps` 及 row 字段（约 15–128 行）。查询按当前 harness 返回非空队列的 Session ID，没有项目筛选，row 中也没有区分后台 drop、普通标记与用户显式强制兑现的字段。共享核心在 `packages/plugin/src/`，不能由 `@magic-context/core` 导入名猜成 `packages/core/`。
3. **信号分层及共享范围**：[`packages/pi-plugin/src/context-handler.ts`](../../packages/pi-plugin/src/context-handler.ts)，约 530–568、843–885 行。硬 `pendingMaterializationSessions` 与 `deferredMaterializationSessions` 是不同的模块级 Set；代码注释把硬信号定位为 `/ctx-flush`，deferred 使用独立 setter／consumer。
4. **硬信号越过 defer**：同一 `context-handler.ts` 的 `runPipeline`，约 5533–5586、5731–5850 行：`hasPendingMaterializeSignal` 参与 `explicitFlush`、cache-busting pass 与回收资格；不是“仅把有待办的信息重新登记”。
5. **实际历史改写**：同文件约 6195–6308 行，硬物化可同车运行 heuristic cleanup；约 6225–6287 行 `clearOldReasoningPi` / `stripInlineThinkingPi` 与持久 reasoning watermark 推进。工具回收还使用 `isCacheBustingPass`，约 6309 行起。逻辑上的 cache-busting 资格和实际 mutation 要分开陈述。
6. **真实生命周期与既有 marker 恢复是不同入口**：`index.ts` 约 1729–1769 行的 `session_start` 处理当前配置／TTL与 clone，1765–1768 行等待 `handlePiCloneSessionStart`；clone helper 可为继承 marker 发软信号。当前普通 native marker 的 re-arm 实际在同文件 2180–2212 行的 `before_agent_start`。先前把普通 marker 恢复写在 `session_start` 是误读，已纠正。
7. **当前手动 wrapup 的真实发布路径**：[`packages/pi-plugin/src/commands/ctx-wrapup.ts`](../../packages/pi-plugin/src/commands/ctx-wrapup.ts)，约 38–41、486–490 行：`runPiHistorianForWrapup` 的 `onPublished` 调 `signalPiDeferredHistoryRefresh(sessionId)` 与 `signalPiDeferredMaterialization(sessionId)`。约 529 行输出仍承诺 queued history “materializes on your next message”。这是一处合同／实现张力，不应隐藏。
8. **历史硬信号合同**：旧私有行为基线 `fc3da3f8b181e5b62290c475ec0edeb9d6b6da05`（`0.40.1-uika.7`）的 `ctx-wrapup.ts` 约 452–461 行明确为“next message”使用 `signalPiPendingMaterialization`。复查命令：`git -C 'D:/Pi/Extensions/magic-context' show 'fc3da3f8b181e5b62290c475ec0edeb9d6b6da05:packages/pi-plugin/src/commands/ctx-wrapup.ts'`。当前文件已经改为 deferred，不能混读两个版本。
9. **操作回执入口（设计轮补充核验）**：[`packages/plugin/src/hooks/magic-context/apply-operations.ts`](../../packages/plugin/src/hooks/magic-context/apply-operations.ts) 的 `applyPendingOperations` 返回值是消息 mutation，不是事务完成；现有 `onBatchComplete` 在正常事务完成后调用，writer 准入前 busy 的 `false` 返回不调用它。此与下文 advisor 的局部回执建议相符，可作为后续设计的接线依据；不代表对应 fixture 已运行或通过。

安装产物交叉核对：`@uika0114/pi-magic-context/dist/index.js` 本次观测的 38108–38110 行对应全会话硬恢复循环，30891、30900 行分别为硬／软物化 setter，33026 行可见 `hasPendingMaterializeSignal` 选择 `explicitFlush`，33040 行可见同信号进入回收资格。行号仅用于本次定位，不是后续版本合同。

上轮静态调查还指出，Pi Web 的部分模型／Skills 元数据读取会走扩展资源加载，而不创建真正的 AgentSession；这使工厂级副作用具有合理的外部触发路径。**本 Record 尚未补上每次事件对应的页面/API 请求追踪，也未独立复现该 HTTP 链路；不得将“可以触发”写成“当时一定点击了该页面”。**

## 现有测试为什么没有拦住

- [`startup-rehydration-signals.test.ts`](../../packages/pi-plugin/src/startup-rehydration-signals.test.ts) 的 `G1 startup pending-op recovery`（约 28–108 行）对生产工厂代码做 AST 提取，明确要求重复初始化时为所有 pending sessions 重新 arm 硬信号。它保护的是现有广域行为，不是暖缓存隔离。
- [`startup-rehydration-context.test.ts`](../../packages/pi-plugin/src/startup-rehydration-context.test.ts) 的 `G1 pending-op rehydration scope`（约 29–154 行）用最近 `lastResponseTime`、`cacheTtl: "59m"`、1% 压力构造 A；A 的普通 deferred drop 原本留在队列。初始化／注册 B 并模拟全局 re-arm 后，断言 A 下一次 context pass 会提前 drop。
- 该测试的注释明确只是 characterize，**不是承诺永久保留广域恢复**。不能仅因为已有断言就将它升级为不可改变的用户合同。
- 测试覆盖了“不在 B 的执行中直接消费 A 的队列”，却没有将“B 的初始化改变 A 下一轮的旧历史”判为失败。问题在后一个隔离边界，而不是跨会话直接执行模型。
- 本轮未运行这些测试。上文只描述静态读取到的 fixture 与断言，不声称它们本次 PASS。

## 候选修法与取舍（已评审；尚待用户裁决）

### D1：上轮提出的生命周期隔离修法（评审不认可为完整首修）

- 从扩展工厂移除对所有 queued-op sessions 发硬信号的恢复循环。
- 在真实 `session_start` 恢复当前 `sessionId` 的待办；不 signal 其他会话。
- 原生 compaction marker 继续走现有 deferred helper，不统一升级为硬信号。
- `/ctx-flush` 的显式强制语义保持不变；不改共享 scheduler、heuristics 或 Provider。

优点：不新增持久字段；直接隔离新会话／只读资源工厂对活跃 A 的影响；可保留真正重建会话时的旧恢复习惯。

**残余问题**：如果仍把当前会话的任何 pending ops 都转成硬信号，那么 A 自己 resume/reload/session_start 时，普通后台待办仍可提前改写暖缓存；重复 lifecycle 事件也可能重复 arm。它解决了错误的广域入口，却未必解决“普通待办不等于强制意图”的语义混淆。当前 wrapup 已 deferred，不能仅用早期手动合同为这一硬恢复背书。

落点顺序也需评估：`session_start` 后续有 clone/inherit/meta 恢复；若在读取当前队列之前尚未完成继承，可能漏掉新继承待办。参见 [`clone-inheritance.ts`](../../packages/pi-plugin/src/clone-inheritance.ts) 约 154–230 行以及 `index.ts` 的 `session_start` 后半段。不建议机械移动代码而不验证该时序。

### D2：普通待办恢复为软信号

- 工厂不发全会话硬信号。
- 在真实当前会话的 context 激活路径，可重试地恢复适用的 deferred 工作信号；普通待办等待既有合法物化机会。
- 不把 `session_start` 作为唯一恢复机会：维护门禁可能拒绝生命周期事件，完整运行时也可能晚安装。若在该事件提前恢复，必须在 clone 完成后；不对每次普通 pass 无条件重-arm。
- 显式 `/ctx-flush` 仍独立使用硬信号。

优点：恢复信号表达“有工作待处理”，不伪造“用户要求现在强制变更”；与当前 wrapup 的 deferred 发布路径更一致。

风险／未决：需要验证有条件的可达性、失败重试及 history/pending 一致性，而不是保证无条件有限时间清空。TTL 依 idle 而非待办年龄，持续响应或 `TTL=never` 可以继续等待；受保护项目也不因一次成功 pass 就全部完成。纯 prefix bust、scheduler 仍 defer 时，实际工作完成与 deferred 信号／marker 消费目前可能不对齐，应独立验证。当前 `/ctx-wrapup` 的 next-message 合同有静态反例；若要严格且跨重建保留，需手动专属意图，不能借普通 pending ops 兜底。

### D3：持久化区分普通与显式意图

普通待办沿用现有 durable queue／marker 表达，不另造持久 deferred 队列；只为确实要求跨重建保证的显式命令保存可识别 force intent。依当前会话与意图种类恢复，并以该意图约定的必要呈现／执行阶段成功确认消费，失败保留以重试；不要把可回滚的 optional cleanup、统计写入全部绑为完成条件，导致反复 cache bust。

优点：从语义上分开“队列存在”和“强制兑现”，能够同时论证缓存保护与手动跨重建保证。

代价：可能涉及 metadata/schema、发布回调、共享 harness 与迁移兼容，范围大于当前入口隔离。不得未经裁决把它扩成数据库或共享 scheduler 重构。需先核对是否已有足够的 durable marker 可以复用，而不是直接新造字段。

### 不建议的捷径

- process-once latch：隐藏第二次工厂副作用，但不能表达不同会话的恢复意图，真实 rebuild／后续新增待办可能失去恢复；不是根因修复。
- 修改缓存 TTL、清空缓存、重启 Pi、清空 pending queue：不修复信号混淆，可能改变或丢失用户历史与待办；均未获授权。
- 仅修一条 Pi Web 页面/API：其他工厂调用者仍可触发同一入口，应修 Magic Context 的恢复边界。
- 将 `explicitFlush` 日志改名：不改变实际回收资格和历史 mutation。

## 实现前／后应验证的最小矩阵

全部先以 mock／fixture 验证，不读真实 Session 正文、不触真实模型、不修改运行库。

1. **暖 A + 普通 deferred pending**：稳定旧 messages、近期 response、暖 TTL、低压力；初始化 B、重复资源工厂初始化，A 的硬信号不得出现；A 下一 context 的旧前缀逐字节不变，pending 保留，reasoning／tool reclaim watermark 不推进。允许合法追加新尾部，不以整个请求文本不变作为错误标准。
2. **真正的 Session 生命周期**：B 无待办／B 有待办都只影响 B；A 自己 resume/reload 的普通待办行为必须按所选合同明确断言，不能只测试跨会话就宣布根因全修。
3. **当前手动 wrapup**：用 stub publication 跑真实 callback wiring；覆盖发布后下一请求及真正 runtime rebuild。若要求下一条立即兑现，应有手动专属意图证明，不能借普通 pending ops 兜底。强制语义若不保留，要明确修正承诺而不是静默改变。
4. **显式 `/ctx-flush`**：仍能按用户意图兑现；不因入口修复误降级合法硬信号。
5. **普通待办条件可达与完成回执**：TTL idle execute、压力 execute、force、纯 prefix bust 分别验证；`TTL=never`／持续低压力的等待行为明确。核验实际 head/pending 成功与 deferred flags／marker 消费是否对应，不把 mutation 资格当作完成证明，也不承诺所有待办一次清空。
6. **原生 compaction / clone**：marker-only、ops-only、两者都有、parent→clone 继承、禁用 compaction 分别覆盖；marker 恢复不能被普通队列恢复无意升级为 hard；clone 后新队列不漏恢复。
7. **失败与重复**：DB 读写失败、heuristics／reasoning persistence 失败、维护阻塞及重复 session_start；恢复可重试、不提前消费 intent、无跨会话信号泄漏。不要用删掉失败断言掩盖恢复退化。
8. **SDK／Web 触发边界**：在 fake resource-loader／SDK factory cache 路径复现模型／Skills 元数据读取只重新执行工厂，不 signal A；再对照真实 session_start。现有 AST 与 fake handler 测试不足以替代这一边界测试。

mock 回归通过后，如需确认真实 cacheRead，需要另行授权包含费用／出站边界的真实请求 Gate。代码测试通过不等于服务端缓存命中已验收。

## advisor 独立评估

评审日期：2026-10-06；advisor Session：`01a10fa9-3311-7065-a2ce-a5a86d8d84fe`。独立上下文只读核验 Owner 源码、历史基线及安装 SDK；动态事实仅引用主 Session 刷新后的摘要，未自行读取运行库或真实 Session。

主 Session 对评审的归纳：

- 认同 D2 作为优先首修候选；D1 只能隔离部分调用范围，不能独立解决普通待办升级为硬权限。
- 恢复落点不能只依赖 `session_start`；应覆盖当前 Session 的实际 context 激活、维护拒绝后的重试和晚安装。
- 保留有独立依据的 hard 路径；不改 Provider、TTL、压力阈值或 SDK factory cache。
- `/ctx-wrapup` 的 next-message、跨重建与 clone 意图需要用户单独裁决；普通缓存首修不冒充手动合同恢复。
- 新发现的 pending-op 准入返回值／完成回执缺口、prefix-only 成功后的 ack 对齐均为静态待测问题，不当成本次运行事故已确认根因，也不自动授权扩大修复面。

以下完整保存 advisor 评审正文，仅将标题层级调整到本节之下，不删减观点。

### 独立评审结论

**推荐 D2 作为缓存问题的最小首修，不推荐把 D1 当作完整修复。** 核心应是：

> 普通待办恢复只恢复“有工作待处理”，不恢复出不存在的“现在强制改写历史”权限；恢复只针对实际使用中的 Session。

此外，**不要把“移到 `session_start`”当成唯一正确落点**。当前存在运行时晚安装及生命周期被维护门禁拒绝的路径，建议以当前 Session 的实际 context 激活作为恢复兜底。

风险优先级如下：

| 优先级 | 判断 |
|---|---|
| 高 | 已静态证实：普通 `pending_ops` 被无差别转换为硬物化信号，而且工厂初始化可以影响同模块内其他活跃实例。 |
| 高 | D1 仅缩小作用范围，保留了普通待办与强制意图的混淆；自身 resume/reload 仍有反例。 |
| 中高 | `/ctx-wrapup` 的 next-message 承诺没有被当前管线无条件保障。这不只是看见 deferred callback 后的猜测，完整管线存在明确反例。 |
| 中 | D2 的最终可达与失败重试必须补测试；现有代码不能支持“任何合法 prefix bust 都会同步消费全部 deferred signals”这种表述。 |
| 中 | 发现一个相关静态缺口：pending-op 写入准入失败返回 `false`，调用方却可能按阶段成功消费信号。尚未测试，不是本次缓存事故已确认的运行根因。 |

**本评审仅为静态判断。** 核验基线为 `f1bd6f8e0c3085bb774b48a9ccf92e0278dd0bb1`；未修改文件，未运行测试、模型请求、服务操作，未读取数据库、真实 Session 或运行日志。动态事实仅引用主 Session 修订后的摘要。

指定的 `PATCH-REGISTRY.md` 在当前 Owner 不存在；已依据 `README.md`、`FORK.md` 的现行指向完整阅读 `PATCH.md`。共享核心实际位于 `packages/plugin/src/`。

---

### 一、已证实的代码缺陷及责任链

#### 1. 缺陷是“权限升级”，不是普通的待办恢复

**源码：**

- `packages/pi-plugin/src/index.ts:1186–1191、1336–1372`
  - `startPiMagicContextRuntime()` 在运行注册阶段枚举待办。
  - `1354–1361`：`getSessionsWithPendingOps(db)` 的每个返回值都会调用 `signalPiPendingMaterialization(sid)`。
  - 不要求该 Session 正在启动、恢复或执行。
- `packages/plugin/src/features/magic-context/storage-ops.ts:12–28、52–100、121–126`
  - 队列记录的是 Session、tag、operation、queued time。
  - 枚举只按 harness 筛选，没有强制意图字段，也没有当前 Session 限定。
- `packages/pi-plugin/src/context-handler.ts:558–562、856–885`
  - 硬物化、deferred history、deferred materialization 是不同的模块级 Set。

**结论：**

`pending_ops` 存在，只能证明“尚有待办”，不能证明用户要求立即兑现。当前恢复代码将前者转换为后者，是可直接从源码确定的语义错误。

这也违反了同一实现内部的信号分层：正常 historian 发布使用 deferred，而重建运行时把这些相同的持久待办升级成 hard。

还有一个强化反例：恢复循环早于 `index.ts:1402–1405` 的 `config.enabled` 返回判断。因此，一个最终不注册正常能力的初始化，也可能已经改变共享信号状态。

#### 2. 硬信号确实能够越过暖缓存 defer

**源码：`packages/pi-plugin/src/context-handler.ts`**

- `5533–5553`：硬信号直接进入 `rideSignals.explicitFlush`，从而授权 cache-busting pass。
- `5567–5578`：它直接参与 heuristic cleanup 的资格判断。
- `5755–5765、5791–5850`：可以读取、应用持久待办。
- `6076–6083`：硬信号还能使 routine cleanup 再次获得执行资格。
- `6244–6297`：可能清除 reasoning、inline thinking，并持久化水印。
- `6301–6372、6542–6544`：工具回收及其水印也受相应资格控制。

所以这不是“重新登记 Session ID、等待原有调度”。它改变了下一次 context pass 的变更权限。

必须区分：

1. **获得变更权限；**
2. **本次确实发生历史 mutation；**
3. **服务端缓存命中因此下降。**

源码证明第 1 项及第 2 项的可达路径；不能仅凭信号或日志标签证明每次都发生第 2、3 项。受保护 pending ops 没被删除，也不能证明没有 reasoning 或其他工具历史改写。

#### 3. Factory cache → 模块级 Set → 旧实例消费的链条成立，但有适用条件

核验了安装 SDK：

`C:/Users/admin/.pi/agent/local-packages/pi-ecosystem-1.0.0-uika1-web2-mc3-20261004/install/node_modules/@earendil-works/pi-coding-agent/dist/core/`

- `extensions/loader.js:86–100`：factory cache 有 cwd、generation 边界。
- `456–484`：缓存命中时直接返回此前的 factory。
- `505–527`：即使返回同一个 factory，仍创建新的 Extension/API 并重新执行 `factory(load.api)`。
- `545–574`：缓存加载与非缓存加载是不同入口。
- `resource-loader.js:491–506、522–525`：资源加载确实调用缓存加载入口。

**充分条件是：同一进程中，复用同一个已加载模块的 factory。** 这时第二次调用不会重新创建模块级 Set；新实例可以向旧实例会读取的 Set 写入。

因此：

- `moduleCache: false` 不能否定上层 factory cache。
- SDK 创建了新 Extension 对象，不意味着插件模块状态被隔离。
- 工厂执行失败后的 `load.discard()` 也不会回滚插件自己写入的模块级 Set。

但不能扩大成：

- 所有 cwd、所有 loader 路径都必然共享；
- 不同进程直接共享这些 Set；
- 某次页面操作已经被证明触发了某次缓存断裂。

**责任应主要落在插件的工厂副作用和信号语义，而不是直接宣判 SDK factory cache 有缺陷。**

安装插件中也核验到相同关键机制：

- `dist/index.js:38108–38110`：全会话硬恢复；
- `30716–30720`：模块级信号 Set；
- `30891–30901`：硬／软 setter；
- `33022–33040`：硬信号参与回收资格。

这证明关键行为存在于所读安装代码，不证明整个制品等同于 Owner HEAD。

---

### 二、运行证据能支持到哪里

按修订摘要，`98,432 → 11,264` 的 cacheRead 下降及约 `217 ms` 的字段时间差，可以支持：

- 确实存在 usage 层面的命中骤降；
- 不能只用长时间闲置解释该样本；
- 加载／恢复、defer 下进入回收分支、实际 mutation、随后命中下降的时序，与上述代码机制一致。

**仍不宜写满的措辞：**

- “每次都是这条 startup setter 触发。”
- “275–276 个恢复计数说明这些 Session 都执行或修改了历史。”
- “11,264 恰好就是 system prompt 和工具定义。”
- “排除了 Provider 路由、缓存驱逐、模型或其他前缀变化。”
- “已证明修复此处即可消除所有低命中。”

另外，`explicitFlush` 并不是来源审计记录：

- `context-handler.ts:5543–5545` 中，符合条件的 deferred materialization 也能进入这个标签。
- 硬 setter 还被 `/ctx-flush`、system-prompt hash change、stable-ID cutover 使用：
  - `commands/ctx-flush.ts:62–64`
  - `index.ts:2327–2336`
  - `context-handler.ts:3095–3119`

因此，修订后的“时序与消费方式支持该机制，但没有每次 signal 的唯一来源证明”是合适表述。**修复可证实的代码错误，不必等待全部历史事故逐次归因；事故归因本身也不能冒充已经闭合。**

---

### 三、D1 为什么不够

D1 有效切断了“初始化 B，影响活跃 A”的一个入口，但没有修复“普通队列等于强制权限”。

#### 具体反例

| 情况 | D1 残余问题 |
|---|---|
| A 在 TTL 内 resume/reload，只有普通 deferred drops | 当前队列仍会被转 hard；暖缓存仍可能提前改写。重建本地实例不等于服务端缓存已经冷却。 |
| marker 与 ops 同时存在 | 即使 marker 保持 deferred，ops 分支仍会把整个 pass 升级为 hard；“没有硬恢复 marker”不足以保护组合状态。 |
| pending ops 因保护窗口留下，重复 lifecycle | Set 在消费前的重复 add 是幂等的；消费后再恢复却会重新 arm。不能用 Set 去重证明跨生命周期幂等。 |
| clone/inherit | 若在继承前查队列，会漏掉刚复制的待办；若继承后全部转 hard，又把继承的普通工作升级成强制工作。 |
| session_start 被拒绝或运行时晚安装 | 只依靠 session_start 的恢复可能根本没有执行。 |

#### Clone 时序已核验

- `index.ts:1765–1768`：等待 `handlePiCloneSessionStart()`。
- `packages/pi-plugin/src/clone-inheritance.ts:161–227`：
  - 复制持久状态；
  - `214–217` 只为迁移成功的 marker 发信号；
  - destination 已有状态时可能提前返回。
- `packages/plugin/src/features/magic-context/storage-clone.ts:510–535、626–636`：
  - pending ops 确实会复制；
  - 返回值独立包含 `pendingOpsCopied`。

**ops-only clone 不能只依靠 marker 回调恢复。** 即使首次冷渲染常能顺带应用，也不应把这种机会当作完整恢复设计。

#### `session_start` 不是充分的唯一入口

另有两个源码支持的反例：

1. `packages/pi-plugin/src/maintenance.ts:67–75` 包装生命周期 handler；共享 `pi-maintenance.ts:26–28` 会在维护暂停时拒绝新工作。
2. `index.ts:1175–1184` 与 `fail-closed-pi.ts:45–68` 支持存储恢复后晚安装完整运行时；`fail-closed-pi.ts:94–110` 的恢复还可能发生在 context 阶段。该代码没有补发完整运行时的 `session_start`。

所以我的建议不是机械移动循环，而是：

> 当前 Session 的恢复应能在实际 context 激活时懒执行；成功读取恢复依据之后才能记为已恢复。session_start 如承担提前恢复，必须在 clone 完成之后，并不能成为唯一机会。

这不需要新增后台重试定时器或扫描其他 Session。

---

### 四、D2 是更合适的最小首修，但可达性不能笼统担保

#### 1. 当前管线怎样处理软恢复

**关键源码：**

- `packages/plugin/src/features/magic-context/scheduler.ts:30–36、65–119`
- `packages/pi-plugin/src/context-handler.ts:5333–5342、5417–5510、5537–5553`
- `packages/pi-plugin/src/inject-compartments-pi.ts:1031–1227`

| 场景 | 静态判断 |
|---|---|
| 暖 TTL、低压力、无其他真实前缀变化 | deferred 本身不授权 mutation，符合修复目标。 |
| TTL idle 到期 | scheduler 可 execute；对应 HARD fold 还有自消费保护。 |
| 压力到达 execute | deferred 可参与物化授权；有机会处理 markerless pending ops。 |
| 真实 model/system/render 变化导致成功且会失去前缀缓存的 fold | pending ops 可以搭乘，不必恢复 hard。 |
| 本地真正缺少 M0/M1 baseline | first-render 本身提供机会；不能把所有启动后的 mutation 都当作回归。 |

**只删全局 hard loop、完全不恢复 markerless deferred，也不够。**

因为 `scheduler=execute` 本身并不总是授权回收。当前设计要求独立的 reclaim ride；`shouldReadPendingOps=true` 不等于 `shouldApplyPendingOps=true`。因此 D2 应恢复软工作信号，而不是简单删除所有恢复。

#### 2. “最终可达”只能是有条件的保证

TTL 比较的是 `now - lastResponseTime`，不是待办年龄：

- 连续响应可以不断延后 idle expiry；
- `cache_ttl: "never"` 明确关闭时间触发；
- 没有后续请求，就没有物化执行；
- 受保护或 incomplete 的目标不会因一次 pass 成功就必然全部完成。

合理保证应写成：

> 持久待办不丢失；在后续符合既有策略的物化机会中，可以重新取得执行资格并处理符合条件的工作。

不应声称“不管后续输入、TTL 配置和压力怎样，都将在有限时间内清空”。

若要求强时限或下一请求必达，那是显式命令语义，不应由普通软恢复偷偷提供。

#### 3. 合法 prefix bust 与 deferred 信号消费并不完全对齐

这是 D2 验收特别需要补的一项。

- `context-handler.ts:5336–5342、5787–5790` 的 deferred consumption 资格主要来自 execute／force。
- 成功且真正 bust 的 HARD fold 可以在 scheduler 仍 defer 时授权应用 pending ops。
- 但 `6703–6708、6768–6773` 的 history consumption／marker drain 不一定因此成立。

所以存在这种静态路径：

> 新 history 已通过真实 fold 呈现，pending ops 已应用，但 deferred flags 或 native marker 没在同一 pass 消费。

这不自动等于历史丢失；它可能表现为 marker 延迟、遗留信号在之后再次唤起清理。

**建议补“纯 prefix bust、scheduler defer”的独立测试。** 若预期本次完成后应消费，应调整“成功回执”条件，而不是拓宽首次 mutation 授权：只有真实成功呈现、覆盖及阶段完成证明，才能确认消费。

#### 4. History 与 pending 一致性有哪些现有基础

值得保留的机制：

- `pi-historian-runner.ts:1429–1513`：
  compartments、drop queue、publication floor、Pi marker 在同一发布事务中落地。
- `inject-compartments-pi.ts:2426–2458`：
  新 M1 字节与 trim boundary 使用同一快照并同事务持久化。
- `context-handler.ts:6775–6910`：
  native marker 要通过 rendered coverage、宿主 API、system snapshot 等价性及 CAS 清除检查。
- `apply-operations.ts:338–349、404–409`：
  protected／incomplete 项保留。

D2 应复用这些机制，不应清空队列、重置缓存或伪造 native marker 来“保证完成”。

#### 5. 一个需要补测的现有失败语义缺口

`packages/plugin/src/hooks/magic-context/apply-operations.ts:459–471`：

- 写入准入遭遇 BUSY／LOCKED 时返回 `false`，保留原字节与待办；
- 这个 `false` 表达“没有 mutation”，不是“阶段成功”。

但是 `context-handler.ts:5818–5849` 在返回后直接设置：

- `materializationSatisfiedThisPass = true`
- `pendingOpsAppliedThisPass = true`

并可能在这里或 `6186–6223` 消费硬／软信号。

**静态后果：** 在适当的失败条件下，尚未获准执行的工作可能被当作已完成一次物化阶段，丢掉重试唤醒。队列没有因此被删除，但“下一次 execute 会重试”的保证被削弱。

建议优先用 fixture 验证，再做局部修复。现有 `onBatchComplete` 回调在 `apply-operations.ts:478–479` 只在正常完成路径调用，可评估用它区分“阶段完成”和“未发生 mutation”，不必先改共享返回类型或共享调度器。

另外，当前 materialization 信号在 reasoning cleanup、最终 history injection 之前就可能消费。故不能把现状描述成“整个 runPipeline 全部成功以后才消费”。不过，**也不应反过来把所有可回滚的 optional cleanup、统计写入都绑成强制 intent 的完成条件**，否则轻微失败可能引起不必要的重复 cache bust。

#### 6. 是否有理由反对“全部改软”

- **普通待办恢复全部改软：赞成。**
- **所有 hard setter 全部改软：反对。**

必须保留 `/ctx-flush`、真实 system-prompt hash change、stable-ID cutover 等有独立依据的硬路径。修复对象是错误的恢复来源，不是删除硬信号能力。

---

### 五、`/ctx-wrapup`：不仅 callback 软，完整管线也没有保障无条件 next-message

#### 1. 当前与旧基线的冲突确实存在

- 当前 `commands/ctx-wrapup.ts:486–490`：发布后发两个 deferred 信号。
- 当前同文件 `529`：仍承诺 “materializes on your next message”。
- 旧基线 `fc3da3f8…` 同文件 `452–461`：
  明确用 hard materialization 实现 next-message，并依赖 startup recovery 跨重建恢复。

现有测试也支持“当前实现有意使用软发布”：

- `commands/ctx-wrapup.test.ts:464–483`
- `context-handler.test.ts:5248–5327`：
  测的是 wrapup **之后再 flush** 的边界采用，不是 wrapup 单独保证下一消息兑现。

#### 2. 我检查了其他可能提供保证的管线机制

不能只从 callback 推断合同失效；但继续向下核验后，仍有完整反例：

1. Session 已经有有效且暖的 M0/M1 缓存，stable-ID 已切换完成。
2. `/ctx-wrapup` 快速发布少量新 compartment，没有 model/system/config 变化，没有需要 HARD 的其他内容变更。
3. 发布后的下一请求仍低于 execute／force，idle 未超过 TTL。
4. `mustMaterializePi()` 不把普通新 compartment 当 HARD trigger：
   `inject-compartments-pi.ts:1211–1227`。
5. `appendCompartments()` 只是插入 compartment：
   `compartment-storage.ts:177–209、348–358`，没有清 M0/M1 或制造强制刷新。
6. publication floor 更新也不是强制信号：
   `storage-meta-persisted.ts:458–471`。
7. `before_agent_start` 对 native marker 的恢复仍只是 deferred：
   `index.ts:2180–2212`。
8. defer 下的 injection 走 cached M1 replay：
   `inject-compartments-pi.ts:2351–2366、2798–2840`。

**结果：下一次正常请求可以继续服务旧 head，待办继续等待。**

因此，next-message 并未被其他管线机制普遍补足。TTL、压力、真正的 prefix change、first-render 可以碰巧让它兑现，但不是该手动命令的保证。

甚至当前错误的全局 hard recovery，也可能偶然替 wrapup 实现了 next-message。**D2 没改 wrapup callback，不代表对用户观察到的时机必然没有影响。** 这正是必须单独处理合同漂移的原因。

以上是静态反例，尚未运行该 fixture。

#### 3. 我的语义建议

我倾向于保留显式手动 wrapup 的可预期生效时机，因为这更符合 Fork 的目的及旧私有行为依据；但不能通过“所有待办恢复都 hard”实现。

需要一次性确认：

1. `/ctx-wrapup` 是“先存档，等待缓存机会”，还是“下一次正常 provider-bound context pass 采用已发布摘要”？
2. 后一种保证是否跨 reload／进程重建？
3. 是否只作用于原 Session，默认不向 clone 继承强制意图？
4. 普通 deferred 工作在 `TTL=never`、持续低压力下等待，是否符合预期？

如果选择缓存优先的软 wrapup，文案应明确等待时机及 `/ctx-flush` 的作用；不能静默删除旧承诺来掩盖差异。

---

### 六、`/ctx-flush` 怎样保留，D3 是否必要

#### `/ctx-flush` 不只是发 hard signal

- `commands/ctx-flush.ts:40–64`：
  先 `executeFlush()`，再发 history、materialization、system-prompt 三类信号。
- `packages/plugin/src/hooks/magic-context/execute-flush.ts:10–31`：
  在事务中直接将 tag 标为 dropped，并移除 pending ops。
- `context-handler.ts:5875–5903`：
  每次 pass 都重放持久 dropped 状态。

这带来两个重要判断：

1. **显式 flush 的主要 drop 效果已经持久化。** 不需要为了保护它，就把所有普通 pending ops 恢复为 hard。
2. flush 成功后 pending queue 可能已经为空。因此 D1 的“看到 pending 就发 hard”，本来也不能可靠恢复 flush 的全部三信号意图，尤其是 adjunct refresh。

首修应保持当前 `/ctx-flush` 的硬路径和持久状态重放，不把它降级为 deferred。

#### 已有 durable 状态能复用到什么程度

核验的三个候选都不能直接表示“用户明确要求下一请求强制采用”：

- `pending_ops`：没有来源／强制级别。
- `PendingPiCompactionMarker`：
  `storage-meta-persisted.ts:3104–3117` 只有边界、摘要、时间等；自动 historian 同样写它。
- `WrapupInProgressState`：
  `storage-meta-persisted.ts:216–227、534–571、665–675` 是有期限的进行中租约；wrapup finally 会释放。它不是完成后待兑现意图。

**不能把 marker 存在直接解释为 force；这会复刻相同错误。**

#### 对 D3 的裁决建议

- **修复普通恢复导致的缓存破坏，不需要先做通用 D3。**
- **若要求手动 wrapup 的 next-message 保证跨重建，则需要可持久区分的显式意图。**

D3 可以比 Record 中的全面方案更小：

- 普通 deferred 工作继续由现有 queue／marker 表达，无需另建持久 deferred 队列。
- 只为确实需要跨重建的显式命令增加最小可识别意图。
- 如果扩展现有 Pi marker，必须处理自动发布覆盖、CAS、clone 筛选以及无 marker 场景；不能仅添加一个字段而忽略所有 writer。
- `/ctx-flush` 的“空队列也强制刷新 adjuncts”不天然属于 native compaction marker；不要为复用而伪造 marker。

恢复普通待办为软、隔离 factory 副作用属于正常 bugfix。新增跨重建强制保证、改变 wrapup 默认时机、将强制意图继承给 clone，则需明确语义裁决。

---

### 七、推荐的最小修改面

#### 第一层：D2 恢复修复

主要在 `index.ts`、`context-handler.ts` 及直接测试：

1. 删除 factory/runtime registration 阶段的全会话 hard pending-op 恢复。
2. 对实际使用中的当前 Session，从持久 queue／marker 恢复 deferred 工作信号。
3. 优先在实际 context 激活时懒恢复；若提前在 session_start 恢复，必须位于 clone 完成之后，并保留晚安装／失败后的实际 context 机会。
4. 只有恢复依据成功读取后才确认恢复完成；不把查询失败当空队列。
5. 不在每次工厂或每次普通 pass 无条件重新 arm，避免让“恢复”变成周期性清理触发器。
6. 若同时移除现有全局 marker 枚举，应以当前 Session 恢复替代，保留既有 marker drain 语义；无需改 marker 算法。

不改 TTL、压力阈值、Provider、共享 scheduler，也不新增 process-once 总闩或后台重试器。

#### 第二层：完成回执的小范围修正

先补失败及 prefix-only 测试：

- 区分 pending apply 的“完成”和“无 mutation／未准入”。
- 核对真实 prefix bust 已完成工作后的 deferred acknowledgement。
- 保留 contention fallback、coverage、CAS 和 reasoning rollback 保护。

若测试证实问题，尽量修 Pi 调用方的完成判定，避免顺带重构共享核心。

#### 第三层：手动合同

按用户确认决定：

- 保留软 wrapup并纠正文案；或
- 恢复手动 next-message，并只为必要的跨重建语义实施小型 D3。

这三层应分别记录完成与验收，不互相冒充。

---

### 八、应改、应保留的测试及 Gate

#### 应改的既有测试

- `startup-rehydration-signals.test.ts:28–105`
  - 不再要求每次工厂为全部 pending sessions 重新 arm hard。
  - 保留 compaction-off、读取失败与 marker 独立性的覆盖。
- `startup-rehydration-context.test.ts:28–142`
  - 将“B 初始化可使 A 下一轮提前 drop”的 characterization 改为隔离断言。
  - 不能只删掉这个分支而不建立替代行为测试。

#### 应保留并补强

- `/ctx-flush` 三信号与实际持久 drop 测试。
- historian 的 deferred publication 测试。
- `context-handler.test.ts:5248–5327` 的 wrapup→flush 边界稳定重放。
- `5466–5582` 的 marker contention、恢复后自然机会处理测试。
- clone 的事务、过滤、destination guard。
- peek-then-drain 测试，但不能只靠源码排列证明失败语义正确。

#### 必须补的最小行为矩阵

1. **暖 A，初始化 B／重复资源工厂**
   - 使用真实恢复 wiring。
   - A 无新增 hard、旧前缀字节不变、待办保留、相关水印不推进。
2. **A 自己 resume/reload**
   - 同样验证普通待办不升级为强制；不能只验跨 Session。
3. **ops-only／marker-only／两者都有**
   - 分别覆盖暖缓存与真正 first-render。
4. **clone**
   - ops 在继承之后才出现；
   - marker 不迁移但 ops 迁移；
   - 重复 lifecycle／destination guard。
5. **wrapup 单独发布**
   - 用真实 callback、完整暖 baseline、低压力、无其他 HARD 条件。
   - 不能额外调用 `/ctx-flush` 或 startup hard setter掩盖问题。
6. **可达性**
   - TTL execute、pressure execute、force、纯 prefix bust；
   - `TTL=never` 的明确等待行为；
   - 处理后下一 defer 的旧前缀稳定重放。
7. **失败**
   - 恢复查询失败、维护拒绝、晚安装；
   - pending-op 写入准入 BUSY；
   - heuristic 异常、reasoning persistence 回滚；
   - injection contention、marker coverage 不足、CAS 丢失。
8. **SDK factory 边界**
   - 同 cwd／generation 的缓存 factory 被多次执行；
   - 第二次工厂失败也不应对 A 留下恢复副作用。

暖缓存 fixture 必须预置稳定 ID、M0/M1、模型和近期响应，排除 first-render、stable-ID cutover 等独立合法 bust；否则很容易得到假阳性或假阴性。

#### 实施与验收 Gate

- **G0：语义与基线**
  - 明确普通恢复选 D2；
  - 单列 wrapup、跨重建强制、clone 意图语义。
- **G1：源码／合成回归**
  - 获得实施授权后运行固定工具链、Pi 与受影响共享测试、类型及 lint。
  - 全部使用隔离状态、合成 Session、mock Provider。
- **G2：宿主／制品**
  - 验证实际目标 SDK 的 factory/lifecycle，而不只是 AST 或手动调用 setter。
  - 独立构建制品并核验来源；源码通过不等于安装包已修。
- **G3：现役启用**
  - 单独授权安装、reload及回滚。
  - 不能简单清空所有 hard Set 当作迁移，因为其中可能有合法显式意图。
- **G4：真实缓存效果**
  - 另行授权费用、出站数据和观测范围。
  - 结合信号来源、实际前缀变化及 usage，不以某次 cacheRead 恢复单独宣判根因闭合。

目前没有任何测试或运行验收 PASS。

---

### 最后两点归档提醒

1. 当前普通 marker re-arm 的实际位置是 **`index.ts:2180–2212` 的 `before_agent_start`**；`session_start:1729–1769` 中主要是配置／TTL及 clone 处理，只有 clone helper 的 marker 回调。不要继续把二者写成同一个入口。
2. **D2 是我推荐的缓存首修；但“D2 修复完成”不等于“wrapup next-message 合同恢复”，更不等于“所有缓存断裂的历史根因已经逐次证明”。** 这三件事需要分别验收。

## 公开 issue 检索补充（晚到的独立工具报告）

来源：2026-10-06 返回的检索 subagent `01a10f94-67b2-7065-a2ce-a5a4ed240ab6`。以下公开条目及版本祖先关系来自该 Agent 的 GitHub API 报告；主 Session 未再独立请求 API，也未核验本地 Fork 对这些提交的保留／改写／回移情况。本补充没有再次送 advisor 评审，不代 advisor 表达新的判断。

主 Session 归纳与边界：

- 没有找到覆盖目标整条链路的现成 issue/PR；这是限定检索结论，不是证明公开历史中不存在修复。
- #257 为“非必要信号引发额外 flush”提供相近先例；PR #350 说明共进程隔离与重复 startup 已被上游关注；#524/#619 支持将 scheduler decision、回收授权和最终可达分开验证。
- 不把公开 `v0.44.3` 的祖先关系等同于本地 `0.44.3-uika.3` 的实现；不据此授权升级、回移或更改运行实例。当前首修建议仍以本地源码与既有 advisor 评审为依据，公开条目作为对照与回归线索。
- 可见性口径需要留意：Owner 文档使用“私有 Fork”的治理称谓，而报告称所访问的 `Uika0114/magic-context` API 返回 `private=false`。这里只保存来源冲突，未独立核验本地远端绑定或当前权限，不把“私有”称谓当作保密保证，不改变分享边界，不提交／推送。

以下完整保存检索报告，仅调整标题层级：

### 结论

**本次未找到完全对应的 issue/PR**，即明确描述并修复以下整条链路：

> MC factory 初始化遍历所有 Pi session 的 `pending_ops` → 重写进程级 pending marker → PiWeb 读 API 也能触发 → 活跃 session 下一次 context 在 `scheduler=defer` 时仍走 `explicitFlush` → 清理旧 thinking/tool、破坏缓存前缀。

但找到了**同类额外 flush、PiWeb 共进程隔离、reclaim ride 门控**的明确证据。尤其是 **#257、PR #350、#524、#619**，值得主 Agent 对照。

**版本边界：**下文“上游已含/未含”来自 GitHub Compare API 对公开 `v0.44.3` 的祖先关系核验；**没有核验本地 `0.44.3-uika.3` 是否保留、改写或回移这些提交**。日期均为 GitHub UTC。

### 与目标机制最相关的条目

| 条目、状态与日期 | 原话短摘及关联判断 | 修复与基线关系 |
|---|---|---|
| **[#257](https://github.com/cortexkit/magic-context/issues/257)** — Variant change unnecessarily flushes pending ops…；**Closed**；2026-07-29 创建，07-31 关闭 | “**The variant change itself does not bust the cache; MC's flush of pending ops does.**” 报告描述 variant change 将 session 加入 `pendingMaterializationSessions`，导致下次请求应用 queued drops。**这是最接近“非必要信号 → flush → 前缀改变”的先例**，但触发源是 reasoning variant，不是 startup/PiWeb factory。 | 已落地主线：[**7d223061**](https://github.com/cortexkit/magic-context/commit/7d2230612a22d28f01c38d88e2578cb0c0ffaf2c)。按 provider 是否把参数纳入缓存前缀，决定是否 flush；否则延后到自然 bust。**上游 `v0.44.3` 已含。**该提交涉及 OpenCode hook/sentinel，不能直接当作 Pi 初始化 marker 已修复。 |
| **[PR #350](https://github.com/cortexkit/magic-context/pull/350)** — support pi-web multi-session and RPC hosts；**Merged**；2026-08-21 创建，08-29 合并 | “**multiple Pi sessions share one persistent Node.js process**”；处理 “shared-process session isolation, duplicate startup work”。与目标的**多 session 共进程、factory 重复初始化**环境高度相关。 | Merge：[**4e429da9**](https://github.com/cortexkit/magic-context/commit/4e429da9fe69a9aa1adc1d8ed65d1b0169681efb)。主要是 child-session 标志改为 `AsyncLocalStorage`、部分 startup maintenance 每进程只认领一次、shutdown 移除监听器。**上游 `v0.44.3` 已含；PR 描述并未说明解决全 session pending marker 重标。** |
| **[#552](https://github.com/cortexkit/magic-context/issues/552)** — Pi loads unrelated OpenCode history…；**Closed**；2026-09-28 创建、关闭 | 公共诊断正文里确实多次出现 “**rehydrated 24 Pi deferred compaction marker session(s)**”，另有 `ride=hardFold+explicitFlush+publishedHistory`。**可作为该 rehydrate 行为早已出现在公开日志中的旁证**；但其中 ride 是 `scheduler=execute` 且混合多个原因，不能据此证明目标的 defer 路径。 | [关闭评论](https://github.com/cortexkit/magic-context/issues/552#issuecomment-5877327908)称 “**Fixed in 0.44.1**”。修复针对项目边界、读取其他项目历史、primer/retrospective 内存占用，**不是针对 pending marker 引起缓存 bust**。未核定这一串修复的唯一 merge SHA；本地是否保留相关修复需主 Agent核对。 |
| **[#524](https://github.com/cortexkit/magic-context/issues/524)** — historian redundancy skip waits on queued drops…；**Closed**；2026-09-24 创建，09-25 关闭 | “**`scheduler === "execute"` is deliberately NOT a ride.**” 报告列出 `hasReclaimRide = hardFold \|\| force \|\| explicitFlush \|\| publishedHistory`；维护者确认普通 execute 不会自行 drain。**直接说明 scheduler decision 与实际应用 pending ops 是两套条件。** | Merge：[**c6efff0d**](https://github.com/cortexkit/magic-context/commit/c6efff0d681ddcd6d56cfa191efa3c982134b14b)。[评论](https://github.com/cortexkit/magic-context/issues/524#issuecomment-5824617531)确认发布于 **0.43.1**：historian 只有在本 pass 确有 ride 时，才把 queued drops 算作即将释放的空间。**上游 `v0.44.3` 已含。** |
| **[#619](https://github.com/cortexkit/magic-context/issues/619)** — Subagents never apply queued ctx_reduce drops…；**Open**；2026-10-04 创建 | “**The drops stay in `pending_ops` … even though the scheduler answers `decision=execute`**”；“`explicitFlush` comes from `/ctx-flush` and a few other materialization triggers”。属于同一门控机制，**但问题方向相反：该清理时一直不清理，而非 defer 时意外清理。** | **虽仍 Open，已有合并提交**：[**35fedc2c**](https://github.com/cortexkit/magic-context/commit/35fedc2c79e1925116b3372597c4734aeb90c9fb)，2026-10-04，标题为 “subagents apply queued drops on execute passes, with signed-thinking accounting”。涉及 Pi `context-handler.ts`、cleanup 与共享 ride 逻辑。**master 已含；上游 `v0.44.3`、`v0.45.0` 均未含。**本地是否回移需核对。 |
| **[#419](https://github.com/cortexkit/magic-context/issues/419)** — Batch Pi transcript mutations…；**Closed**；2026-09-03 创建、关闭 | 报告将 queued drops、auto reclaim、reasoning cleanup、history refresh 都列为前缀变动来源。**主题高度相关，但其判断未被维护者接受。**[维护者原话](https://github.com/cortexkit/magic-context/issues/419#issuecomment-5531643596)：“**almost every claim in this issue is wrong**”，并称修改缓存前缀的决策已按阈值延后、批处理。 | **未找到与该 issue 对应的已合并批次化修复。**不能把 Closed 解读为“报告被证实且修复已发布”，也不能把报告中的 prototype 数据当作上游验收。 |

### 有缓存／重启症状，但不能归为同一根因

| 条目、状态与日期 | 证据与区别 | 修复情况 |
|---|---|---|
| **[#572](https://github.com/cortexkit/magic-context/issues/572)**；**Closed**；2026-09-29 → 09-30 | “**m[0] is rematerialized on every transform pass (`reason=render_config`)**”。确认原因是 measured/proven context window 增长反复改变预算 identity，**不是 pending ops 初始化信号**。 | Merge：[**6e9ce511**](https://github.com/cortexkit/magic-context/commit/6e9ce511780b32718ef6f02e5956f887216f65c4)；[评论](https://github.com/cortexkit/magic-context/issues/572#issuecomment-5908422988)确认 **0.44.4** 修复。**上游 `v0.44.3` 未含**；本地回移情况待核对。 |
| **[#610](https://github.com/cortexkit/magic-context/issues/610)**；**Closed**；2026-10-03 → 10-04 | “**the rebuild belongs on the first turn … not on the turn after**”。确认涉及 idle expiry、aborted attempt 错记 response，以及日期/system prompt 更新晚一轮，引起第二次 rebuild。**也是多余重写，但触发链不同。** | 默认 TS 路径 merge：[**9304b7ab**](https://github.com/cortexkit/magic-context/commit/9304b7abf534dc5bd997c0f9b5cf5c2e7b4543c5)，Rust 后续另行合入；[评论](https://github.com/cortexkit/magic-context/issues/610#issuecomment-5984922097)确认 **0.45.0** 发布。**上游 `v0.44.3` 未含**。 |
| **[#454](https://github.com/cortexkit/magic-context/issues/454)** — Pi 更新后只剩约 7.5k cached；**Closed**；2026-09-16 → 09-17 | 症状很相似，但报告者[最终确认](https://github.com/cortexkit/magic-context/issues/454#issuecomment-5710180307)：“**It was coming from another extension that quietly updated, not mc.**” | **不是已确认的 MC 修复案例，没有对应 MC 修复 commit。**不应据缓存余量相似归为同根因。 |

另有 **[#315](https://github.com/cortexkit/magic-context/issues/315)**（Closed，2026-08-13 → 08-14）明确讨论 “Pi runs pending-op SQL on every pass, including defer”；已由 [**fd13d54a**](https://github.com/cortexkit/magic-context/commit/fd13d54a130c8724f59913a9394c9ab5fd0eead1) 修复，且上游 `v0.44.3` 已含。**这项是 defer 时多余 SQL/tag scans，不等于 defer 时实际执行 flush。**

### 给主 Agent 的核对重点

1. **区分“恢复持久 pending 状态”与“要求下一次强制改写前缀”。**这是根据 #257、#524 得出的修复思路，不是上游已确认裁决。
2. **检查 PR #350 的保护范围是否漏掉 pending marker 初始化。**它解决了部分共进程 startup 工作，不代表所有模块级状态都已隔离。
3. 回归应同时覆盖 **读 API／重复 factory／reload 后的 defer**，以及真正的 `/ctx-flush`、history publish、force 和恢复场景；#619 提醒不能为了缓存稳定而让 pending drops 永远无法落地。

#### 访问及验证范围

- 使用公共 GitHub REST/Search API 与现成 `gh api --method GET`；没有访问其他仓库的内容。
- `Uika0114/magic-context` 可安全只读访问，但 API 返回 **`private=false`、`fork=true`、`has_issues=false`**，issues GET 返回空数组，因此没有 fork issue 可补充。
- 精确搜索 `getSessionsWithPendingOps`、`signalPiPendingMaterialization` 均为零结果；这只是限定检索结果，**不是全量历史不存在的证明**。
- **未读本地源码、会话、密钥或 profile；未写文件/Record；未执行 doctor、安装、构建、测试、部署或模型请求。**

## 调查阶段已做／未做（设计稿编写前）

- 已做：只读复核指定会话 usage 元数据、关联变更日志、Owner 源码、现有测试内容、历史私有提交与安装关键代码；写入本 Record；advisor 独立静态评估已完整保存，主 Session 已纠正 marker 生命周期入口误读并更新候选方案；晚到的公开 issue 检索报告及其版本、归因、可见性边界也已完整补入。
- 未做：实现修改、源码／mock 测试运行、完整单变量／HTTP 复现、公开相关提交的本地保留／改写／回移对照、advisor 对晚到公开资料的追加评审、部署、reload、重启、真实业务模型请求、缓存修复验收。
- 文档校验通过：表中 5 行 usage 元数据与指定 JSONL 逐项相符；7 条相对链接有效；UTF-8／LF、尾随空白及敏感值模式检查无异常；advisor 完整章节均保存。
- Git 核查通过：Owner HEAD 未变，工作树仅此新增 Record，暂存为空，`git diff --check` 通过；本次未触动 Operations 既有变更。
- 工作区校验通过：`powershell -NoLogo -NoProfile -ExecutionPolicy Bypass -File 'S:/Operations/scripts/Test-Operations.ps1'` 全部 PASS（9 Skills、28 Systems、独立子工作区边界及入口 lint）。以上均为文档／工作区校验，不是源码 mock 回归或真实缓存修复验收。
