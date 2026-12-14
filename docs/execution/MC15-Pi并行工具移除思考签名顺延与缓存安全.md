# MC-15：Pi 并行工具移除思考签名顺延与缓存安全

2026-12-14。本页是私有补丁 `MC-15`（Pi 适配层在移除并行工具调用部件时顺延回合级 `thoughtSignature` 并守住消息边界）的执行规格与验收真源。长期 Fork 原则见 [FORK.md](../../FORK.md)，私有补丁台账见 [PATCH.md](../../PATCH.md)，`0.49.71` 基线边界见 [U1 执行单](U1-MC-0.49.71上游同步与私有补丁收敛.md)。

**当前状态（2026-12-14）：执行单已落盘（G0 设计与边界核定完成）；尚未修改产品源码、测试、manifest 或锁文件，未构建候选 tarball，未触及现役实例。**

## 1. 背景与根因链路

### 1.1 Gemini / Cloud Code Assist 并行工具调用的签名落位契约

在 `@earendil-works/pi-ai` 的 Google 系列适配器（`dist/api/google-generative-ai.js` 与 `dist/api/google-shared.js::convertMessages`）中：

1. **入站落位**：当 Gemini 3/4 Thinking 模型在同一 `model` 回合并发发出多个 `functionCall` 时，上游仅在**第一个 `functionCall` 部件**附带该步推理的加密签名 `thoughtSignature`，后续兄弟 `functionCall` 部件不带签名。若模型当步仅做内部推理而未流式输出可见 `thought: true` 摘要文本块，归一化后的 `PiAssistantMessage.content` 形如：
   `[ { type: "toolCall", id: call_0, name: "ctx_reduce", arguments: {...}, thoughtSignature: "<base64>" }, { type: "toolCall", id: call_1, name: "exec", arguments: {...} } ]`（无 `type: "thinking"` 块）。
2. **出站回传**：在最后一条人类纯文本 `user` 消息之后的活跃多步工具轮次内，上游强制校验每一条含 `functionCall` 的 `role: "model"` 消息——其**首个 `functionCall` 部件**必须原样携带该回合的 `thoughtSignature`，否则直接拒绝请求并返回 `HTTP 400 INVALID_ARGUMENT`（缺 `thought_signature`）。

### 1.2 `packages/pi-plugin/src/transcript-pi.ts` 的三处结构性缺口

`transcript-pi.ts` 的 `setText`（810–816 行）、`setToolInput`（876–878 行）与 `replaceWithSentinel`（925–932 行）均已通过展开原对象显式保留 `PiToolCall.thoughtSignature`；唯独完整结构移除路径存在三处缺口：

1. **缺口 A（主触发路径：`commit()` 滤除并行首工具时丢弃回合签名）**
   - 位置：`packages/pi-plugin/src/transcript-pi.ts:296-322`。
   - 机制：当同条 `PiAssistantMessage` 不含 `type: "thinking"` 块时，`tagTranscript`（`packages/plugin/src/shared/tag-transcript.ts:165-167, 402-404`）判定 `requiresToolArcSkeleton = false`，允许已完结工具弧走 `remove()` → `markToolRemoval()` 完整移除。当模型按同轮搭车策略并发发出 `[ctx_reduce(thoughtSignature), 业务工具]`（或首工具命中陈旧 `ctx_reduce` 清理 Pass 1b、重复调用去重 Pass 3、显式 `drop`），随后在同一活跃轮内触发 `execute` 压缩时，`commit()` 执行 `message.content.filter((_, i) => !parts.has(i))` 直接删去 `content[0]`，未将 `thoughtSignature` 顺延至存活的新首工具 `content[1]`。
   - 后果：活跃轮内残留无签名的 `role: "model"` `functionCall`，每次请求必撞上游 `HTTP 400`。若下游代理网关保留了无状态 `400 -> 全历史剥签名重试` 兜底，当前轮每一步都会承受一次 `400` 失败重发并把上游缓存建立在“去签名分支”上；待下一轮新用户发言使活跃轮前移、首跳恢复携带完整历史签名直通 `200` 时，整段历史对话因含签名与上一轮去签名缓存前缀逐块失配，引发缓存命中率跌至仅剩 `systemInstruction + tools` 的断崖重算。
2. **缺口 B（同源边界：无 `thinking` 块但含线上 `text` 与带签名 `toolCall` 共存）**
   - 位置：`packages/pi-plugin/src/transcript-pi.ts:578-598` 与 `packages/plugin/src/shared/tag-transcript.ts:165-167, 402-404`。
   - 机制：Anthropic 路由的签名思考必然表现为 `kind === "thinking"` 块，而 Gemini 路由可在无 `thinking` 块的情况下将签名挂在 `toolCall.thoughtSignature`（或空白/非空文本的 `textSignature`）上。若某条 `PiAssistantMessage` 无 `thinking` 块，但同时含有会发往线上的 `text` 块（非空文本或携带非空 `textSignature`）与携带 `thoughtSignature` 的 `toolCall`，一旦该消息内全部 `toolCall` 被 `remove()` 移除且配对 `toolResult` 被 `finalizeToolRemovals()` 抽走，不仅 `toolCall` 上的 `thoughtSignature` 彻底丢失，残留的纯文本 `assistant` 消息还会与下一条 `assistant` 直接相邻——而 `google-shared.js::convertMessages` 不合并相邻 `role: "model"` 消息，会直接制造违反 `user`/`model` 交替约束的非法序列。
3. **缺口 C（工具全删后残留无签名尾部空 `text("")` 壳消息）**
   - 位置：`packages/pi-plugin/src/transcript-pi.ts:316-321`。
   - 机制：Gemini 常在 `functionCall` 之后流式追加一个无签名空文本块 `{ type: "text", text: "" }`（参见 `packages/pi-plugin/src/context-handler.ts:1132`）。当仅含 `[toolCall(s), { type: "text", text: "" }]` 的消息中全部 `toolCall` 被移除后，`next.content` 仍剩 1 个无签名空文本元素，导致 `next.content.length === 0` 为假而漏入 `emptyRemovedMessages`，在输出数组中残留无任何线上有效部件的空壳 `assistant` 消息。

## 2. 修复设计与核心不变量

本补丁严格收敛于 Pi 适配层 `packages/pi-plugin/src/transcript-pi.ts`，**零共享核心（`packages/plugin`）修改、零 Rust 模块修改、零 SQLite Schema 或持久化格式变更**。

### 2.1 不变量 I1：并行工具部分移除时的签名顺延（`commit()`）

在 `commit()` 处理 `for (const [index, parts] of removals)` 且 `message.role === "assistant" && Array.isArray(message.content)` 时：

1. **提取首个被删工具签名**：按原始 `message.content` 下标升序扫描被标记移除的索引 `i`（`parts.has(i)`），记录第一个满足 `part?.type === "toolCall" && typeof part.thoughtSignature === "string" && part.thoughtSignature.length > 0` 的签名字符串 `inheritedThoughtSignature`。
2. **单点无覆盖顺延**：构造过滤后的新数组 `nextContent = message.content.filter((_, i) => !parts.has(i))`。当 `inheritedThoughtSignature !== undefined` 时：
   - 检查 `nextContent` 中是否**已有任何存活 `toolCall` 携带非空 `thoughtSignature`**；若已有（例如删除的是后续工具而原首工具存活，或异常输入下已有签名），**严禁覆盖或新增第二个工具签名**；
   - 若所有存活 `toolCall` 均无签名，且 `firstToolIndex = nextContent.findIndex((p) => p?.type === "toolCall")` 存在（`!== -1`），通过对象浅拷贝将签名挂到新的首个存活工具上：
     `nextContent[firstToolIndex] = { ...(nextContent[firstToolIndex] as PiToolCall), thoughtSignature: inheritedThoughtSignature }`。
3. **引用不可变性**：顺延仅替换 `nextContent[firstToolIndex]` 的新浅拷贝对象，绝不原地改写 `source` 或调用方传入的原始 `PiToolCall` 对象引用。

### 2.2 不变量 I2：线上 `text` 与带签名 `toolCall` 共存时的骨架保护（`createAssistantTranscriptMessage()`）

在 `createAssistantTranscriptMessage()` 构建 `TranscriptMessage` 时：

1. 静态检查原始 `msg.content` 是否同时满足：
   - 至少存在一个**携带非空 `thoughtSignature` 的 `toolCall`**；
   - 至少存在一个**会发往线上的 `text` 块**（`part.type === "text"`，且 `(typeof part.text === "string" && part.text.trim().length > 0)` 或 `(typeof part.textSignature === "string" && part.textSignature.length > 0)`）。
2. 若同时满足，则在返回的 `TranscriptMessage` 上设置默认属性 `requiresToolArcSkeleton: true`：
   - 在 `createPiTranscript()` 既有 `if (options.preserveReasoningToolArcs === false)` 分支（`transcript-pi.ts:254-257`，对应 `openai-codex-responses` 与 `openai-responses`）及 `context-handler.ts:11014` 子代理已剥离思考分支中，原有的显式 `false` 覆写顺序保持在后，确保 OpenAI Responses 原生移除批次与子代理思考剥离契约零行为变化；
   - 纯工具消息（`[toolCall_0(sig)]` 或 `[toolCall_0(sig), toolCall_1]`，含仅附带无签名空 `text("")` 的情形）**不**命中该条件，继续允许完整移除单工具（成对抽空）或并行首工具（走 I1 无损顺延），不产生多余骨架开销；
   - 含线上文本与带签名工具的回合在回收时统一走 `skeleton_real`（保留工具壳与原始 `thoughtSignature`，仅将 `toolResult` 替换为 `[dropped §N§]`），同时守住回合签名与 `model -> user -> model` 交替分隔符。

### 2.3 不变量 I3：工具移除后仅余无签名空白 `text` 的空壳消息归一回收（`commit()`）

在 `commit()` 的 `removals` 循环内（此时 `parts.size > 0` 必成立）：

1. 定义辅助谓词 `isUnsignedBlankTextPart(part)`：`part?.type === "text" && (typeof part.text !== "string" || part.text.trim() === "") && (typeof part.textSignature !== "string" || part.textSignature.length === 0)`。
2. 当 `message.role === "assistant"` 经 `parts` 移除工具部件后，若 `nextContent.length > 0` 且 `nextContent.every(isUnsignedBlankTextPart)`，并且 `(!Array.isArray(nativeItems) || nativeItems.length === 0)`，则将 `nextContent` 归一为空数组 `[]`，使其自然命中既有的 `next.content.length === 0` 分支并登记入 `emptyRemovedMessages`。
3. 未发生工具部件移除（不在 `removals` Map 中）的普通纯文本/空文本消息完全不经过该分支，确保既有空白决策（`trailingBlank`）与拷贝标签惰性语义零扰动。

### 2.4 缓存确定性、存量会话自愈与代理层职责边界

- **`execute` → `defer` 重放字节级幂等**：I1、I2、I3 均为输入消息结构的纯函数。`execute` pass 首次落库 `tags.status = 'dropped'`（及 `NATIVE_TOOL_REMOVAL_MARKER`）后，后续每一次暖缓存 `defer` pass 通过 `applyFlushedStatuses` 重放相同的 `remove()` / `skeletonReal()` 集合，`commit()` 产出的前缀消息字节与 `execute` pass 100% 逐字节相等，不触发 `lkg_slots` 回退或 `pi-dispatch-identity` 校验分歧。
- **存量会话自愈**：Pi 会话 JSONL 原始条目始终完整保留模型原始输出的 `toolCall_0.thoughtSignature`。新包在获准重载后，即便会话数据库内早已将历史并行 `ctx_reduce` 记为 `dropped (full)`，重放阶段亦会自动把原始条目中的 `thoughtSignature` 顺延给存活兄弟工具。
- **下游代理层边界（不跨仓混修）**：不在下游反代网关侧对缺失签名的兄弟 `functionCall` 做跨部件猜签名或借签名——反代仅见裁剪后的线上面貌，无法区分客户端是删了首工具还是同回合本来就有多个无签名从属工具，盲补会导致多部件重复带签名。反代侧是否收敛历史遗留的 `HTTP 400 -> 全历史剥签名重试` 静默兜底，作为独立仓库的可观测性治理议题单独裁决，不在本单处理。

## 3. 改动面与目标文件清单

| 类别 | 路径 | 职责与边界 |
|---|---|---|
| 产品代码（唯一） | `packages/pi-plugin/src/transcript-pi.ts` | 在 `createAssistantTranscriptMessage()` 落地 I2，在 `commit()` 的 `removals` 分支落地 I1 与 I3；不改公开函数签名与导出面 |
| 专项回归测试 | `packages/pi-plugin/src/transcript-pi-thought-signature.test.ts` | 覆盖下方 `S01–S10` 全部单元、Google Wire 转换与 `context-handler` `execute → defer` 双轮前缀深相等回归 |
| 私有补丁台账 | `PATCH.md` | 源码实施收口时在 `Net behavior differences` 表末追加 `MC-15` 条目及退役条件 |
| 执行单（本文件） | `docs/execution/MC15-Pi并行工具移除思考签名顺延与缓存安全.md` | 维护设计契约、场景映射与分层 Gate 状态 |
| 候选制品元数据（仅 G2 准入时） | `packages/pi-plugin/package.json`、`packages/pi-plugin/src/private-package-metadata.test.ts`、`bun.lock` | 仅在获准打包新候选 `0.49.71-uika.2` 时同步版本与单行 workspace lock；仅做 G1 源码验证时不提前升版 |

工作树避让说明：开工与提交时严禁触碰、暂存或回滚工作树内既有的无关修改（以 `git status --short --branch` 实时核对为准，一律使用显式文件路径暂存与提交）。

## 4. 回归场景矩阵（S01–S10）

| ID | 场景定义 | 必须观察到的结果 |
|---|---|---|
| S01 | 双并行无 `thinking` 消息 `[tc0(ctx_reduce, sig=S), tc1(exec)]` 移除 `tc0` | `tc0` 与配对 `toolResult` 被完整移除；存活 `tc1` 继承 `thoughtSignature: S`；原始输入数组中的旧 `tc1` 对象引用未被原地污染 |
| S02 | 三并行无 `thinking` 消息 `[tc0(sig=S), tc1, tc2]`：① 仅移除 `tc0`；② 同时移除 `tc0` 与 `tc1` | ① `tc1` 获得 `thoughtSignature: S`，`tc2` 保持无签名；② `tc2` 获得 `thoughtSignature: S`；任何情况下同消息最多只有一个存活 `toolCall` 带签名 |
| S03 | 并行消息 `[tc0(sig=S0), tc1]`（或合成输入 `[tc0(sig=S0), tc1(sig=S1)]`）仅移除 `tc1` | 存活首工具 `tc0` 保持原有 `S0` 不被覆盖，不产生额外签名改动 |
| S04 | 并行无 `thinking` 消息 `[tc0(sig=S), tc1]` 两个工具全部被移除 | `assistant` 与两条 `toolResult` 均入 `emptyRemovedMessages`，经 `finalizeToolRemovals()` 后整组从消息数组中干净抽走 |
| S05 | 附带 Gemini 流式尾部无签名空文本 `[tc0(sig=S), { type: "text", text: "" }]`（及并行带尾部空文本全删）移除全部工具 | 工具删尽后残留的无签名空 `text("")` 归一为空并入 `emptyRemovedMessages`，`finalizeToolRemovals()` 后不残留空壳 `assistant` |
| S06 | 无 `thinking` 但含可见文本 `[ { type: "text", text: "先清理旧标签" }, tc0(ctx_reduce, sig=S) ]`（及带 `textSignature` 空文本变体）在 `preserveReasoningToolArcs !== false` 下执行回收 | `requiresToolArcSkeleton` 为 `true`；回收落为 `skeleton_real`（保留 `tc0` 与 `thoughtSignature: S`，`toolResult` 缩为 `[dropped §N§]`），不出现相邻 `assistant` 碰撞或丢签名 |
| S07 | 含 `thinking` 块的并行消息 `[thinking, tc0(sig=S), tc1]` 在 `preserveReasoningToolArcs: true` 下回收 `tc0` | 保持既有 `requiresToolArcSkeleton = true` → `skeleton_real` 行为不变，`tc0.thoughtSignature` 原位保留 |
| S08 | `preserveReasoningToolArcs: false`（`openai-responses` / `openai-codex-responses`）含 `thinking`、`text` 与 `toolCall(thoughtSignature)` 的批量原生移除 | `requiresToolArcSkeleton` 仍被显式置为 `false`，完整移除与 `providerPayload.items` 同步删除行为同既有 `native-removal-*` 套件 100% 一致 |
| S09 | `registerPiContextHandler` 集成链路（模型 `api: "google-generative-ai"`）：活跃轮内发生 `execute` 回收并行 `ctx_reduce`，紧接下一步暖缓存 `defer` pass，再模拟同库新 `context` 重放 | `execute` 输出中存活兄弟工具携带原 `thoughtSignature`；紧随的 `defer` pass 共享前缀与 `execute` 逐字节 SHA-256 相等；`tags` 中 `ctx_reduce` 为 `dropped`/`full` |
| S10 | 真实 `@earendil-works/pi-ai` Google Wire 转换断言（调用 `convertMessages` 序列化 S01/S02/S05/S06 输出） | 生成的 `contents` 严格满足 `user`/`model` 交替（零相邻 `role: "model"`），且每个活跃轮 `model` 工具回合的首个 `functionCall` 部件均携带预期 `thoughtSignature`、从属兄弟 `functionCall` 无重复签名 |

## 5. 分层 Gate 与实施步骤

### Gate G1：源码实现与离线回归（开发授权后执行）

1. **前置核查**：在 `D:/Pi/Extensions/magic-context` 运行 `git status --short --branch`，确认无其他并行会话占用且隔离既有无关未暂存文件。
2. **源码与测试落地**：按 §2.1–2.3 修改 `packages/pi-plugin/src/transcript-pi.ts`，新增 `packages/pi-plugin/src/transcript-pi-thought-signature.test.ts`（覆盖 `S01–S10`），同步更新 `PATCH.md`（新增 `MC-15`）与本执行单状态。
3. **定向与包级离线检查**（在清理 `NODE_ENV` 与 `MAGIC_CONTEXT_TEST_DATA_DIR` 的干净环境下，以 `packages/pi-plugin` 为 `cwd`）：
   - 定向回归：`bun test src/transcript-pi.test.ts src/transcript-pi-tool-pairing.test.ts src/transcript-pi-thought-signature.test.ts src/overwall-wire-shapes.test.ts src/native-removal-batch.test.ts src/native-removal-independent-review.test.ts src/context-handler-stale-reduce.test.ts`
   - 类型与代码规范：`bun run typecheck`、`biome check src/transcript-pi.ts src/transcript-pi-thought-signature.test.ts`
   - Pi 包全量回归：`MC_SLOW_TESTS=0 BUN_JSC_useOMGJIT=0 bun test --parallel=4 --timeout 30000`
   - 仓级补丁与路径检查：`git diff --check`（注：上游 `scripts/check-docs-layout.sh` 对私有 Fork 既有入库的 `docs/research/*`、`docs/specs/*` 与 `docs/pi-runtime-mechanism.md` 报历史白名单不匹配；本单新增路径须满足零新增报错）
4. **显式路径本地提交**：仅按显式文件路径暂存并提交本单所属改动（禁 `git add .` / `git add -A`，未获单独授权禁 `git push`）。

### Gate G2：干净归档构建与双图隔离装配（需在 G1 通过且确认构建候选制品时执行）

1. 升级候选版本至 `@uika0114/pi-magic-context@0.49.71-uika.2`（同步 `packages/pi-plugin/package.json`、`private-package-metadata.test.ts` 与 `bun.lock` workspace 版本行），生成干净源提交并以 `git -c core.autocrlf=false -c core.eol=lf archive` 导出独立归档树。
2. 在取消 `NODE_ENV` 的隔离环境中执行冻结依赖安装、`bun run --cwd packages/pi-plugin build`（复核 `dist` 零 `NODE_ENV` 折叠、Worker 入口完整、`@earendil-works/pi-ai` 保持外置）与 `npm pack --ignore-scripts`（Windows 解包校验统一调用 `$env:SystemRoot\System32\tar.exe`）。
3. 在 `D:/Pi/Package-Lab` 独立目录分别针对公开 Pi `1.0.0` 与固定 C1 SDK `1.0.0+uika.1` 执行双位置正常装配与打包后离线行为验证（验证打包产物实跑 `S01` / `S09` / `S10` 通过，零真实网络请求、零现役库触碰）。

### Gate G3：现役实例切换与热重载验收（高边界操作，须获用户单独明确授权）

1. 未获单独明确授权前**严禁**修改现役 Profile `settings.json`、解包覆盖现役槽位或触发 `:626` 会话 `/reload` / 进程重启。
2. 获准切换时：先将验证通过的 `0.49.71-uika.2` tarball 用系统 `System32\tar.exe` 解包至目标版本化包目录（禁填裸 `.tgz` 路径），保留上一版 `0.49.71-uika.1` 可即时回退目录；遵循热重载优先策略，在相关活跃会话空闲期协调切换，不以旧库覆盖现役 `context.db`。
3. 现役观测判据：后续长会话在 Gemini 3/4 Thinking 模型上再次命中“同轮并发 `[ctx_reduce, 其他工具]` + 轮内中途 `execute` 回收”时，下游代理日志应保持零 `[Signature-Retry]` 触发，跨轮次切换新用户消息时不再出现由“去签名重试缓存分支切回正常带签名分支”引起的 `cacheRead` 断崖跌落。
