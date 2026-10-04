# Magic Context 私有差异清单

这是一份持续维护的源码差异说明，供个人 Fork 月度更新使用，不是安装流水或新增架构方案。按行为维护条目；保留行为不等于永久保留当前实现。下文“待裁决”均是维护建议，未经用户确认不得据此删除功能或扩大兼容范围。

## G0 目标版本复核入口

2026-09-30 的 [MC 0.44.3 × Pi 0.99.1 静态 Record](docs/research/2026-09-30-Record-pi-0.44.3-G0-patch-coverage.md) 保存逐项覆盖、源码指针与后续验证计划。MC-09 已静态覆盖；MC-02 的直接 Pi 路径部分覆盖，但目标 SDK 不导出 package.json，Web 嵌入式解析不能整体退役。其他条目按 Record 分类前移，R1 恢复范围仍待裁决。以下旧比较基线不代表新候选已经形成或现役已经升级。

## 比较基线

- 私有仓：`Uika0114/magic-context`；上游：`cortexkit/magic-context`，`upstream` push 已禁用。沿用现有 `master`，本轮未改变分支或 tracking。
- 源码核对点：`e0610ad6a78168b5dd96b5b4611edb874071a389`。
- 已吸收的上游基线：`4e429da9fe69a9aa1adc1d8ed65d1b0169681efb`，也是本次本地 `upstream/master` 与 HEAD 的 merge-base；未 fetch，不代表远端最新状态。
- 私有分发对象：`packages/pi-plugin/package.json` 中的 `@uika0114/pi-magic-context@0.40.1-uika.6`，Pi peer / dev 基线为 `0.84.4`。其他 workspace 不因此改成私有发布线；源码版本不证明现役安装状态。
- 比较应使用准确基线，不把 ahead 数量当补丁数量：

```sh
git diff --stat 4e429da9fe69a9aa1adc1d8ed65d1b0169681efb HEAD
git diff 4e429da9fe69a9aa1adc1d8ed65d1b0169681efb HEAD -- packages/pi-plugin packages/plugin
```

### 不再算本地补丁的内容

- Pi Web 多 AgentSession / RPC 支持已经在上游基线的 PR [#350](https://github.com/cortexkit/magic-context/pull/350) 中；早先私有修复 `e2c93f13` 已由 `5f4a2b1d` 撤回。更新时检查上游是否保留等价能力，不再次移植旧补丁。
- OMP 支持、普通子进程无 shell 启动、持久失败元数据、测试 preload 隔离等已有机制来自上游；以下只记录对它们的实际增量。
- Dreamer Windows path containment 修复不在这份私有 diff 中，不能因存在其他 Windows 修复就认定它已解决。

## 当前差异

所有代码和测试路径均相对仓根；测试入口见文末。2026-09-14 的 [组件级调查](docs/research/2026-09-14-Record-pi-patch-provenance-and-rehydration.md) 和 2026-09-15 的 [真实 factory/reload 调查](docs/research/2026-09-15-Record-pi-factory-recovery-scope.md) 均完成相关离线检查；没有构建、安装或真实模型请求。

### MC-01 — 私有制品身份与 Windows 构建清理

- **目的**：避免私有包被当成公开包发布，固定本轮宿主与直接依赖，并让清理构建产物不依赖 POSIX `rm`。
- **必须保留**：Pi 包的私有名称、`private: true`、repository 归属、精确依赖与锁文件对应；清理不触及源码，普通 build 只清理指定 JS 入口和带 `-` 的 JS chunk；脚本带 `--all` 时（即包的 `clean` 命令）才移除整个 `dist`。
- **位置**：`packages/pi-plugin/package.json`、`bun.lock`、`packages/pi-plugin/scripts/clean-dist.mjs`。变更起点 `c1e1144a`，宿主迁移 `913fc1a3`，后续版本提交更新包身份。
- **检查**：核对 package 与 lock；在获准的隔离构建目录中检查遗留 chunk 被清理、其他文件不被普通清理误删。此清理脚本没有独立测试文件；`prepublishOnly` 会构建，不是只读检查。
- **删除条件**：上游提供等价跨平台清理即可删除清理实现；私有身份和版本锁定是本 Fork 的分发约束，不因一个功能被上游吸收而删除。无需把 monorepo 的每个锁文件变化都当成产品功能。

### MC-02 — 从实际宿主解析隐藏子代理 CLI

- **目的**：Pi `0.84.4` 使用 `dist/bundle/cli.js`；嵌入式宿主的 `argv[1]` 不是 Pi，且不能假定包导出 `package.json`。避免误启动 Web 自身或依赖 Windows `.cmd` shim。
- **必须保留**：已有 Pi CLI 优先；嵌入宿主从宿主/模块路径查找 Pi/OMP 包，优先读取包声明的 `bin`；拒绝指向包根或词法越界的候选；找到入口后用 runtime + CLI 参数、无 shell 启动。该检查不等于 realpath/symlink 安全边界。
- **位置**：`packages/pi-plugin/src/subagent-runner.ts` 中 `isPiCliScript`、`resolvePiCliFromPackageRoot`、`resolvePiCliFromSearchRoot`、`resolveBundledPiCli`、`resolvePiInvocation`；来源 `5acdb77f`。
- **检查**：同目录 `subagent-runner.test.ts` 的纯 helper、bundled CLI、embedded host 和无 shell spawn 用例。使用虚构 package 布局与 mock child，不证明所有真实安装布局均适用。
- **删除条件**：上游等价解析或宿主公开机制覆盖当前 CLI 与 Web 安装形态，并通过同组检查；不硬编码本机安装目录。旧布局兜底是否仍值得维护见 R2。

### MC-03 — 空文本时保留终态错误

- **目的**：Provider 已报告失败但 assistant 文本为空时，不把可诊断的错误降级为 `no_assistant`。
- **必须保留**：在 `sawAgentEnd` 路径先判定 `error` / `aborted` / `length`，再检查空文本；保留错误描述，`length` 仍分类为 `truncated`。
- **位置**：`packages/pi-plugin/src/subagent-runner.ts` 的 child close 结果分类；来源 `1baf7820`。
- **检查**：`subagent-runner.test.ts` 的 `preserves provider errors when the terminal assistant text is empty` 及既有 aborted / length / 空输出用例。
- **删除条件**：上游保留相同错误优先级并通过回归。它是小范围诊断修复，目前没有仅为缩小 diff 而删除的理由。

### MC-04 — 手动 wrapup 遵守 two-pass 配置

- **目的**：让 `/ctx-wrapup` 与自动 Historian 使用相同的 `historian.two_pass` 配置，不因入口不同改变执行策略。
- **必须保留**：boot 与当前项目配置都向命令注入 `twoPass`，每个手动 chunk 传给既有 `runPiHistorian`；不另写第二套 Historian。
- **位置**：`packages/pi-plugin/src/index.ts` 的 wrapup 注册/运行时依赖解析，`packages/pi-plugin/src/commands/ctx-wrapup.ts` 的 `RegisterCtxWrapupDeps`、`runPiWrapup`；来源 `1baf7820`。
- **检查**：`packages/pi-plugin/src/commands/ctx-wrapup.test.ts` 中执行选项传递与 boot/runtime wiring 用例。wiring 部分是源码断言，不是完整装载证据。
- **删除条件**：上游两个入口已统一配置传递，且既有 two-pass 与单次执行策略保持正确。

### MC-05 — wrapup 下一次消息物化与启动恢复

- **目的**：修复低压力手动 wrapup 发布成功后仍不物化，以及运行时重建丢失进程内信号的问题。
- **当前行为**：wrapup 的 `onPublished` 发出 `signalPiPendingMaterialization`（flush-grade）并保留 history refresh；启动在 compaction 开启时枚举当前 harness 的所有 `pending_ops` Session 并重新发出 flush-grade 信号。原有 pending Pi marker 的恢复仍用 deferred 信号。
- **应保留的需求**：显式 wrapup 承诺的下一次消息物化，不能因低压力或运行时重建而永久搁置；启动恢复是否应覆盖所有 pending ops 尚待 R1 裁决。
- **位置**：`packages/pi-plugin/src/commands/ctx-wrapup.ts`、`packages/pi-plugin/src/index.ts`、`packages/plugin/src/features/magic-context/storage-ops.ts` 的 `getSessionsWithPendingOps` 及 `storage.ts` 导出；来源 `19a7d2b2`。复用原表，没有新增 schema。
- **检查**：`ctx-wrapup.test.ts`、`ctx-wrapup-signals.test.ts`、`startup-rehydration-signals.test.ts`；`context-handler.test.ts` 的首个低压力 pass；共享 `storage-ops.test.ts` 的 harness 隔离。`startup-rehydration-context.test.ts` 使用真实 DB/query/signals/context handler 做对照；`index-in-process-latch.test.ts` 新增实际 factory + shutdown/re-init 用例。两者均不启动完整 SDK AgentSession，也不验证真实缓存费用。
- **删除条件**：上游对显式操作提供等价持久意图与恢复机制，并同时验证低压力物化、后台延迟语义、多 Session 和重建边界。不要把“启动时全量 flush”本身当成永久契约。

### MC-06 — Historian 失败冷却与一次性恢复

- **目的**：防止自动 Historian 在失败后反复启动；避免重启绕过冷却，也避免一次性恢复意图被临时门禁吞掉。
- **必须保留**：复用持久失败次数/时间，以 1、2、4、8、15 分钟封顶冷却；调度与实际执行都检查，普通压力、紧急压力、重启恢复一致。成功清除失败状态；显式 wrapup 可通过原有 `forceDrainQuota` 绕过自动冷却。
- **恢复边界**：等后续 context event，而不是新增计时器；无可处理历史、租约冲突、wrapup 或执行时新冷却不消耗恢复意图，真正调用 runner 才消耗，包括同步 throw。当前 `model_cooldown` 字符串会跳过同模型短重试，转入已有 fallback chain。
- **位置**：`packages/pi-plugin/src/pi-historian-runner.ts` 的 `getPiHistorianRetryDelayMs`、`runPiHistorian`、`isTransientHistorianPromptError`；`context-handler.ts` 的 `pendingHistorianRecoverySessions`、`maybeFireHistorian`、`spawnPiHistorianRun` 与清理；来源 `e0610ad6`。
- **检查**：`pi-historian-runner.test.ts` 的持久冷却、wrapup bypass、fallback 用例，以及 `context-handler.test.ts` 的低/高压力、boundary、lease、fresh-cooldown、initial-wrapup、sync-throw 恢复用例。
- **删除条件**：上游统一重试/恢复机制覆盖这些入口和竞争边界。不要求永远保留本地 Set 或具体接线；错误字符串特判见 R3。

### MC-07 — 有界 tokenizer 输入

- **目的**：限制长无分隔文本进入同步 BPE 的单次输入，降低主事件循环长时间阻塞风险。
- **必须保留**：每块最多 4,096 个 UTF-16 code units，不拆 surrogate pair，全部文本均参与估计、不截断消息；大文本分块计数不承诺等于整串分词。
- **位置**：`packages/plugin/src/hooks/magic-context/read-session-formatting.ts` 的 `estimateTokens`；来源 `e0610ad6`。这是共享核心，影响范围不只 Pi adapter。
- **检查**：同目录 `estimate-tokens.test.ts` 的短文本、special token、长串、确定性和 surrogate 边界。现有测试没有整次调用耗时 SLA，也没有代表性长会话的估算误差阈值。
- **删除条件**：上游 tokenizer 或估算实现消除相同长输入阻塞，并验证估算质量。不能只因精确计数看起来更正确就恢复无界同步输入；也不能把分块说成彻底解决所有冻结。

### MC-08 — 脱敏扫描去除重复后缀遍历

- **目的**：避免长 key 和赋值文本触发重复扫描，同时保留敏感文本识别能力。
- **必须保留**：`isSecretKey` 保持分类语义；quoted key、命令行标点和嵌套赋值中的敏感值仍可脱敏，正常标量诊断不被误抹掉。
- **位置**：`packages/plugin/src/shared/redaction.ts` 的 `isSecretKey`、`SECRET_TEXT_PATTERNS` 与 `redactSecretText`；来源 `e0610ad6`。同样属于共享核心，不能只验证 Pi 显示。
- **检查**：同目录 `redaction.test.ts` 的长输入、嵌套赋值、占位符标签及已有标量/敏感文本用例；仅使用虚构值。
### MC-09 — Pi 子进程 token 记账识别 usage 形状

- **目的**：Pi 路径子代理（historian/editor/sidekick/dreamer 等）以 `pi --print --mode json --no-session` 运行，`message_end` 消息携带 `AssistantMessage.usage = { input, output, cacheRead, cacheWrite, ... }`；而 `tokenObjectFromMessage` 只认 OpenCode 的 `info.tokens` / `tokens` 形状，导致 `subagent_invocations` 的 token 四列恒为 0。补上 `usage` 回退后 Pi 调用的精确 token 进入既有记账表。
- **必须保留**：仅新增回退分支；OpenCode 两种既有形状优先级不变，Pi `usage` 中 reasoning/totalTokens/cost 等额外字段被累加器忽略；多轮 assistant 消息沿用既有求和语义（每轮 input 均计，即计费口径）。
- **位置**：`packages/plugin/src/features/magic-context/subagent-token-capture.ts` 的 `tokenObjectFromMessage`；配套新增同目录 `subagent-token-capture.test.ts`。2026-09-28。
- **检查**：新测试文件覆盖 Pi usage 形状、两种 OpenCode 形状回归、多轮求和、非 assistant 跳过、非有限值归零；`dream-task-token-telemetry.test.ts` 等既有 recordChildInvocation 相关用例不回退；`pi-plugin` 的 `bun run typecheck` 通过。仅离线验证，未含真实 Provider。
- **删除条件**：上游 `tokenObjectFromMessage` 等价支持 Pi `usage` 形状并通过同一组回归；不得以“表里已有模型/时间列”为由回退提取。

### 配套测试调整（不另算产品功能）

- `packages/pi-plugin/src/tools/todo-view-pi.test.ts` 接受上游动画的四种合法 glyph，而不是固定某一帧。
- `packages/pi-plugin/src/context-handler.test.ts` 的源码断言兼容 CRLF；磁盘 fixture 延迟清理并触发 GC 以释放 Windows WAL 句柄。
- `packages/pi-plugin/src/pi-historian-runner.test.ts` 默认 mock 项目注册，避免 runner 测试触发本地模型/bootstrap 下载。
- 上游具备等价测试修复后可删除重复修改。不要扩大为忽略异常、跳过断言或默认容忍失败。

## 反驳与取舍建议（实现边界待裁决）

目前没有证据说明这些需求本身可无损删除；优先质疑实现范围和兼容负担，而不是为了减少条目否定已经修复的问题。

### R1：启动时全量 pending ops 升级为 flush-grade，可能过宽

`getSessionsWithPendingOps` 只按 harness 过滤，没有区分手动 wrapup 与后台排队操作；`startPiMagicContextRuntime` 枚举后写入模块级信号集合。因此，新建一个绑定运行时也可能给同进程其他 Session 的队列重新置位，而不只恢复刚重启的 Session。现有低压力测试刻意在有效 cache TTL 内强制物化，证明绕过延迟确实发生。

**已确认与证据**：用户确认恢复本身必要。组件级对照证实另一 handler 注册本身不消费 A，启动枚举/置位使 A 下一低压 pass 物化；新增真实 factory 测试进一步确认 B 初始化确实给 A 置位。A 的 shutdown 会清临时信号，同进程 re-init 仍需恢复；因此 process-once latch 不能直接包住恢复。这些是现状刻画，不把全量策略冻结为需求；没有完整多 AgentSession 装载或服务端缓存费用证据。

**待裁决**：优先将全库置位收窄为拿到当前 Session 身份后仅恢复自身，评估既有 `session_start` / clone 导入接线；不删除恢复、不改手动 wrapup 的立即信号、不新增 schema。这只收窄 Session 范围，仍允许重新打开的 Session 恢复自己的后台队列；若要“只恢复手动意图”，还需独立的持久意图设计。首次 context 方案也不能把启动后新排入的后台操作误认成遗留恢复。详见上述 factory 调查；生产策略尚未改动。

### R2：CLI 解析的旧路径与多层兜底是否还有收益

**来源澄清**：上游基线已有 `require.resolve`、`dist/cli.js`、最终 PATH 兜底、当前 Pi/OMP CLI 识别和无 shell 启动。`5acdb77f` 本地修复新增 package `bin` 优先、物理祖先查找、bundled 路径识别，并将 Pi/OMP 双包身份用于搜索；不是从零新造所有兼容分支。无效 bin 回落到旧文件是本地 helper 的明确行为，测试也覆盖。源码提交证明实现来源，不证明用户逐条选择过这些细节。

**建议**：先明确自己要维护哪些实际安装形态；只有确认不再支持的旧布局才删兜底，或者对损坏 manifest 改为可诊断失败。不能直接删除上游原有 OMP 支持，也不必把这段逻辑再抽象成通用 launcher 框架。

### R3：`model_cooldown` 字符串特判不应无限长大

**来源澄清**：上游的 `isTransientHistorianPromptError` 已按 `429`、`rate limit`、`timeout` 等错误字符串判定短重试，并已有 fallback；`e0610ad6` 本地补丁只在这一分类函数增加 `model_cooldown` 不短重试的特判。错误文案变化可能恢复普通 429 短重试，但不等于全部持久失败冷却失效，也不是无界重试。

**建议**：当前特判可以保留，但不要继续堆 Provider 名称/文案白名单；上游若提供可复用的结构化重试信息，再考虑替换。是否仍需要此特判，由实际使用的错误契约决定，不为它单独新建错误分类体系。

## 下次更新怎么检查

1. 选择值得吸收的上游基线，对照 MC-01～MC-08 逐项确认已覆盖、需迁移或待裁决；不机械保留全部旧提交。
2. 本地实现继续复用已有 runner、storage 和 helper；避免改动无关上游代码，也不为这份清单额外重构。
3. 在依赖已准备、测试环境已隔离并获授权后，选相关测试运行；通过再另行构建/安装。以下是入口，不是本轮通过报告：

```sh
# 从仓根进入 Pi 包；bunfig.toml 自动载入 test-preload.ts。
cd packages/pi-plugin
bun test src/subagent-runner.test.ts src/commands/ctx-wrapup.test.ts src/commands/ctx-wrapup-signals.test.ts src/startup-rehydration-signals.test.ts src/startup-rehydration-context.test.ts src/index-in-process-latch.test.ts
bun test src/pi-historian-runner.test.ts src/context-handler.test.ts src/tools/todo-view-pi.test.ts

# 再进入共享核心包，使用该包自己的隔离 preload。
cd ../plugin
bun test src/features/magic-context/storage-ops.test.ts src/hooks/magic-context/estimate-tokens.test.ts src/shared/redaction.test.ts
```

两个 preload 均设置临时 `MAGIC_CONTEXT_TEST_DATA_DIR` / `XDG_DATA_HOME`；不要绕过它们，也不要把真实凭据或现役数据带进测试。`packages/pi-plugin` 的 `bun run test` 会先安装依赖，`typecheck` 会先生成 retina-local-fs 输出，`build` 会清理并写入 dist；这些不是纯文档检查。

源码中的测试存在不等于测试当前通过；旧 `CHANGELOG.md` 的通过数/Windows 失败基线属于旧证据，不作为这次或下次免验理由。本文不替代真实进程、缓存成本、OMP、共享 schema 迁移和安装态验收。
