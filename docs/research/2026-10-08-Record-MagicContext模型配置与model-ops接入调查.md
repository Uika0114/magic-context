# Magic Context 模型配置与 model-ops 接入调查

调查日期：2026-10-08（本机 +08:00）；调查类型：只读源码／安装制品静态核查。对象为 Pi 适配，不是现役模型配置盘点。本文是时点证据，不替代 Owner 当前源码、配置或部署入口。续接中断时先确认本文不存在，未覆盖既有 Record。

## 结论摘要

1. **Pi 主对话模型、MC 的 Historian／Editor、Dreamer、Embedding 是不同配置与消费链。** 注册 Pi 模型和让 MC 角色选用它是两步；切换主会话模型不会令所有 MC 角色随之切换。
2. 当前源码 HEAD 为 `3ec101758cc9922db08972ee798de2e7d4948954`；启动器选择的安装目录为 `mc-0.44.3-uika.4-pi1-20261007`，包版本 `0.44.3-uika.4`。安装 MC 的 24 个发布文件与该目录保留的 tgz **逐字节一致**。本次没有核验进程装载、实际配置值或真实调用。
3. Pi 选模字段位于 `historian.pi`、`dreamer.pi`、`dreamer.pi.tasks.<task>`；`historian.two_pass` 留在角色元数据层。**没有独立 Editor 配置节**；Editor 使用解析后的 Historian 有效主模型，不遍历其 fallback 链。
4. **Sidekick 已退役**：源码及安装包会删除并忽略顶层和命名 profile 内的 `sidekick`，不应再向 Skill 提供 Sidekick 选模方法。
5. 用户级 MC `profiles` 是内部模型 overlay，不是 Pi Harness Profile／AgentDir，也不隔离凭据、Session 或数据库。合并为用户基础 → 用户定义的选中 profile → 经过安全约束的项目层。
6. Embedding 走 MC 独立 provider，不走 Pi chat 注册表／原生认证；MC 凭据替换支持的是用户级 `{env:VAR}`／`{file:path}`，不是 Pi `models.json` 的 `!command`、`$VAR`／`${VAR}`。配置加载可能自动迁移、备份和替换用户文件，不能拿 loader／setup／doctor 当纯静态检查。
7. 有两个需要方法页明确警示的实现边界：`dreamer.maxTokens` 虽可解析并传入 Pi runner，但 Dreamer 子进程的 calibration 入口提前返回，不能据此宣称已强制请求输出上限；`embedding.model` 在 local 路径实际被采用，与 schema／文档的“ignored for local”描述冲突。

## 1. 范围、导航与版本证据

已遵循导航 `S:/Operations/Home.md` → `CONTEXT.md`、`Systems/index.md`、`Systems/Pi.md`，进入 MC 源码 Owner `D:/Pi/Extensions/magic-context`。适用规则为 `D:/Pi/Extensions/AGENTS.md`；复核仓内及本次进入的子树，无其他 `AGENTS.md`／`CLAUDE.md`（排除 `.git`、依赖和构建目录）。已读源码 `README.md`、`FORK.md`、`PATCH.md`、`packages/pi-plugin/README.md`、根／Pi package metadata；写作前完整读共享 `grill-record/SKILL.md` 与 `RECORD-FORMAT.md`。

| 层级 | 本次可确认的基线 | 不能据此推出 |
|---|---|---|
| 源码 | `develop`，HEAD `3ec101758cc9922db08972ee798de2e7d4948954`，提交日期 2026-10-06，`docs(pi): record uika.4 G2 package acceptance` | 所有在运行进程已采用 HEAD |
| 发布来源追溯 | Owner 执行页记载制品源 commit `9983e4abfe4942bde592b5ed6b884db6017f3652`；本次 `git diff --name-only 9983e4ab… HEAD -- packages/ assets/magic-context.schema.json CONFIGURATION.md README.md FORK.md PATCH.md package.json` 无输出 | 本次重新构建或重新验收了该 commit |
| 启动选择 | `C:/Users/admin/.pi/profiles/magic/scripts/Start-PiMagic.ps1:204` 的 `$magicPackageRoot` 固定到下述 `.4` 安装根；Web 入口继承该 Owner 链 | 活进程一定已重启／reload |
| 安装 MC | `C:/Users/admin/.pi/profiles/magic/packages/mc-0.44.3-uika.4-pi1-20261007/install/node_modules/@uika0114/pi-magic-context`；`package.json` 为 `@uika0114/pi-magic-context@0.44.3-uika.4`，peer Pi／pi-tui 精确 `1.0.0` | 任一角色配置有效、凭据有效、请求成功 |
| 安装 SDK | 同安装树 metadata：coding-agent `1.0.0+uika.1`，pi-ai／pi-tui `1.0.0`；与受管 Web 树的 `sdk.js`、`defaults.js`、pi-ai `models.js` 字节相同 | SDK 对象单实例或现役对象身份 |
| 工作树 | 开始及续接时只有 ` M docs/execution/D2-Pi待办恢复与缓存安全.md`，无暂存改动；本任务不改该文件 | 可以覆盖其他代理的改动 |

制品追溯以 Owner 执行页 `docs/execution/D2-Pi待办恢复与缓存安全.md:130–148` 为历史来源说明，**本次安装身份和行为判断另有现场字节／源码证据**，不是仅引用旧回执。该页的现役装载叙述未由本次重新实测。

- tgz：`C:/Users/admin/.pi/profiles/magic/packages/mc-0.44.3-uika.4-pi1-20261007/tgz/uika0114-pi-magic-context-0.44.3-uika.4.tgz`
- tgz SHA-256：`e5121e8c7db8464c3142faf87189f0bb971c98f527f73865fdc99d717a496005`
- 用 Python 标准库 `tarfile` 在内存读取发布成员、与安装文件比对：24 文件，missing／mismatch／extra 均 0；没有解包到磁盘，没有 import 包入口。
- 安装 `dist/index.js` SHA-256：`07eebf65b19fe3306d6ce26a4caabce0daade39271d662d77d6547e1a67c27d6`。
- 安装 `dist/historian-calibration-extension.js` SHA-256：`1b943355de6ebaab774167af7a976b360e958021412c4a0aa43d09c98291838b`。
- 安装 package metadata 没有 `gitHead`／`sourceCommit`；不能称 metadata 自证源码提交。tgz 内也不含 `magic-context.schema.json`，schema 入口是源码 Owner 的 `assets/magic-context.schema.json`。

以下源码定位均核对本次 HEAD 的实际行号，路径若未写绝对根则相对 MC Owner。安装 bundle 的关键分支另列于第 9 节。区分：**源码支持 → 制品含该实现 → 进程装载 → 有效配置 → 真实角色成功**，本次仅核前两层的静态材料。

## 2. 配置地图：位置、profile 与合并优先级

### 2.1 路径不是由 Pi AgentDir 自动决定

| 配置层 | 当前实现路径／选择 | 说明 |
|---|---|---|
| 用户级 MC | 绝对 `XDG_CONFIG_HOME` 下的 `cortexkit/magic-context.jsonc`；XDG 缺省／非绝对时为 HOME 的 `.config/cortexkit/magic-context.jsonc` | Windows HOME 先 `USERPROFILE`，再 `HOME`，再 `homedir()`；同 base 优先 `.jsonc`，其次 `.json`，不是同时加载两份 |
| 项目级 MC | 传入 cwd 下 `.cortexkit/magic-context.jsonc`，其次 `.json` | 是所选项目目录，不是 Pi AgentDir 的 `settings.json` |
| 本机 Magic 启动器 | `PI_CODING_AGENT_DIR` 指向 `profiles/magic/agent`，`XDG_CONFIG_HOME` 指向 `profiles/magic/config` | 因后者才得到 `C:/Users/admin/.pi/profiles/magic/config/cortexkit/magic-context.jsonc`；本次**没有读取该含密文件** |
| 遗留路径 | Pi 自己的用户 legacy `~/.pi/agent/magic-context.{jsonc,json}`、项目 `<cwd>/.pi/magic-context.{jsonc,json}`；共享 location migrator 另知道 OpenCode 的项目根／`.opencode/` 来源 | 优先共享 CortexKit 路径；共享 base 不存在时，Pi loader 可读取其自己的 legacy fallback，不借用不同的 OpenCode 文件 |
| 显式路径接口 | Pi `LoadPiConfigOptions` 只有 `cwd`；底层 `loadRawConfigFile({configPath,tier})` 有明确路径参数 | 底层是带迁移副作用的实现接口，不是 Pi 用户可用的通用 `--mc-config` 选项；未发现 Pi loader 的 `MAGIC_CONTEXT_CONFIG` 环境变量 |

证据：`packages/plugin/src/config/migrate-config-location.ts:73–119,186–200`，`homeDir()`／`configHome()`／CortexKit path helpers 与 Pi-only legacy fallback inventory；`packages/pi-plugin/src/config/index.ts:42–43,90–126,528–569`，路径优先及 `resolvePiLegacyFallback()`；启动器 `:204,261–264`。迁移注释里的旧 “HARD CUTOVER” 不能覆盖当前 Pi loader 已存在的只读 legacy fallback。

### 2.2 MC profiles 与 Harness Profile 分离

`profiles.<name>` 只能由用户定义，包含 `historian`／`dreamer` 下的 `opencode`、`pi`、`omp` 模型选择块：`model`、`fallback_models`、对应 qualifier。不能包含 embedding、prompt、timeout、task execution、存储或调度策略。`profile` 是用户默认选择名；项目可选用户已知的名字，不可自定义 `profiles`。

```text
用户 raw 基础（去掉 profile/profiles）
    + 用户定义的选中 profile（项目有效选择名优先）
    + 项目 raw（先 stripUnsafeProjectConfigFields，再约束）
    → 最后 schema/default/recovery
```

- 对象深合并；数组／标量覆盖，不拼接 fallback 数组。选中 profile 只覆盖一处模型时，基础 fallback 和其他 Harness 设置可保留。
- 未知选择名：告警并使用基础配置，**不自动回到用户默认 profile**。项目无效空选择会告警，再使用用户有效默认。
- 项目可以通过已授权的名字选用用户 profile 的 Historian 模型；不能自己写 Historian 的模型／fallback／thinking 去绕过用户信任边界。
- 项目 `historian` 选模字段及 `runner`／`host_runner` 被移除；项目 `dreamer` 模型与调度 overlay 可保留。项目 hidden-agent prompt／permission／tools 被移除。
- embedding 的 endpoint／provider／fallback_provider／query_instruction／document_prefix 以及 api_key 等受项目安全过滤；不要把“project overrides user”解释成所有敏感字段任意覆盖。

证据：`packages/plugin/src/config/profiles.ts:21–106`，`resolveConfigProfile()`；schema `:399–468`，profile-only strict blocks；Pi loader `:270–291,589–634`，`mergeRawConfigs()` 与实际合并；`packages/plugin/src/config/project-security.ts:20–61,480–654`，信任边界。

Harness Profile／AgentDir 决定 Pi settings、模型注册和认证入口，启动器也可以为它设置 XDG；MC 命名 profile **不会创建另一 AgentDir、认证作用域或存储空间**。跨 Harness 同用 CortexKit 文件并不等于跨 Harness 共用 Provider 登录。

## 3. Pi 逐角色／节级字段表

### 3.1 统一模型 entry 语法

- 使用 `provider/model-id` 字符串，或 `{ "model": "provider/model-id", "thinking_level": "high" }`。按**第一处 `/`**拆 provider，后续 `/` 属于 model ID（例如多段 ID），不是另一配置层。
- `fallback_models` 新形状是 entry **数组**。旧 singleton 仅由迁移兼容，不作为新方法模板。
- Pi qualifier 接受 `off|minimal|low|medium|high|xhigh|max`，本身可缺省。对象和 Harness 块是 strict：Pi 不接受 `variant`、OMP 的 `auto`／`inherit`；不要把 Pi CLI 的各种 selector 写法直接当 MC schema 方法。
- 模型存在性不是 schema 检查：entry 的 model 在 schema 中只是 string；还要经过当前 Pi registry 的解析。不要以 JSON 可解析推断已注册。

证据：schema `:35–41,182–240,281–300,348–373`；`packages/plugin/src/shared/model-resolution.ts:43–128`，规范化、顺序与 model+qualifier 去重；`packages/pi-plugin/src/dreamer/index.ts:136–189`，registry 验证。

### 3.2 角色选择、输出／窗口与 timeout

| 角色／消费者 | 精确选模与控制键 | 必填／缺省、是否独立 | 输出／上下文／timeout 的真实入口 |
|---|---|---|---|
| Historian | `historian.pi.model`、`.fallback_models`、`.thinking_level`；`historian.disable` | 没有内置默认模型；角色配置可缺省，但自动／手动 Historian 须有可解析的主 entry；`disable=true` 不运行。独立于主会话模型和 Dreamer | `historian.maxTokens` 可缺省；`historian.temperature` 可缺省（0–2）。没有 `historian.pi.contextWindow` 等独立窗口旋钮。顶层 `historian_timeout_ms` 默认 600000、schema 最小 60000 **ms** |
| Editor／two-pass | `historian.two_pass`（默认 false） | **没有 `editor` 或 `historian.editor` 选模块**；与有效 Historian primary 共用模型、thinking、temperature、maxTokens、timeout | 每次 Editor 调用使用同一调用级 timeout；失败或输出无效保留已验证 draft，不用 Historian fallback 链 |
| Sidekick | 不存在受支持选模字段 | `sidekick` 顶层及 profiles 内旧块被删除并告警 ignored；不是“未配置所以暂不运行” | 没有当前可用的 Sidekick `thinking`、`timeout_ms` 方法 |
| Dreamer 默认 | `dreamer.pi.model`、`.fallback_models`、`.thinking_level`；`dreamer.disable` | 可独立选；没有 MC 内置默认模型；缺省 Dreamer 块不注册。**存在块但无显式模型链**有不同的 Pi 子进程缺省行为，见第 4 节 | `dreamer.maxTokens` 仅 number optional，无 schema 默认；当前 Pi 不能保证该上限被写入请求。没有独立 Dreamer contextWindow。角色 block 没有 timeout_minutes |
| Dreamer 任务 | `dreamer.pi.tasks.<task>.model`、`.fallback_models`、`.thinking_level`、`.timeout_minutes` | 任务可以分别选模；未写相应字段时按第 4 节继承。timeout 默认 20、schema 最小 5 **minutes** | executor 以任务剩余 deadline／abort 管理；Pi child 还有固定 30 分钟 subprocess ceiling，不是配置字段 |
| Cue compressor | `mural.model`，以及 `dreamer.pi.tasks.compress-cues.*` | `mural.model` 是 `compress-cues` 的中间优先级选择，不是独立 Mural 作者；Mural 渲染本身确定性执行 | 使用该 Dreamer task 的 timeout／fallback／输出路径，无独立 Mural maxTokens 或 thinking 配置 |
| Embedding／检索 query | `embedding.*`，见下表 | 与上述 chat 角色独立；储存向量与 query 使用同一所选 provider／模型，以 passage/query 参数区别 | `max_input_tokens` 是输入块限制；不是输出 token、聊天 contextWindow。没有可配置 thinking 或角色级 timeout |

Historian `maxTokens` 的实际缺省：`runPiHistorian()` 有已知 primary window 时按其输出元数据计算 reserve（目录输出缺省 32000，缺省 reserve 受共享窗口 25% cap）；window 未知时取 32000。显式 `historian.maxTokens` 直接作为 configured output，不按该缺省 cap 再缩小。调用前 producer window guard 用**候选自己的** registry contextWindow，并为系统文本／输出预留空间；不能把主会话的 contextWindow 当 Historian 的窗口，也不能把输入切块预算当 API 输出上限。

Historian chunk 基础预算为窗口 25%，clamp 8000–50000；未知时 128000 只是尺寸估算的保守 fallback，**不是宣布目标模型真实支持 128k**。Pi 调用前 `context-handler.ts` 提供候选 registry 的 `maxTokens`／`contextWindow`；registry 不认识的 metadata 仍属未知。

证据：`packages/pi-plugin/src/index.ts:950–1025`，`resolveHistorianFromConfig()`；`packages/pi-plugin/src/pi-historian-runner.ts:550–570,1070–1284`，输出预算／Editor；`packages/pi-plugin/src/context-handler.ts:4370–4410`，host output/context resolver；`packages/plugin/src/hooks/magic-context/derive-budgets.ts:35–39,73–145`；`producer-window-guard.ts:50–81`；`packages/plugin/src/shared/window-geometry.ts:19` 的 reserve cap；schema `:623–700,1253–1258`；Dreamer `task-config.ts:16–65`、Pi Dreamer `packages/pi-plugin/src/dreamer/index.ts:531–538,598–627`。

另有 `dreamer.tasks.<task>.token_budget`，schema 要求正整数但无统一默认；tool-loop runtime 默认分别为 map-memories／curate 1500000、verify／verify-broad 1700000、retrospective 300000、maintain-docs 1600000、refresh-primers 350000（其他任务不由该表赋预算）。这是累计 prompt tokens（input＋cache read＋cache write），不是单响应输出上限。`dreamer.tasks.maintain-docs.max_tokens` 默认 12000，限制拟议 ARCHITECTURE／STRUCTURE 文档合计 token，不是 Provider maxTokens。这些 task metadata 不属于 `dreamer.pi.tasks` 的四个 execution keys；`token_budget` 和 docs `max_tokens` 也不在当前 live allowlist。证据：schema `:484–498,597–607`；`packages/plugin/src/features/magic-context/dreamer/task-registry.ts:32–43`；`task-config.ts:42–57`。

**可解析元数据 ≠ Pi 已接入旋钮：** shared schema 还接受 top_p／prompt／tools／permission／maxSteps／UI metadata，文档说明多数映射 OpenCode AgentConfig；本次未在 Pi adapter 找到 `historian.top_p`／`historian.maxSteps`／`historian.prompt` 或 `dreamer.temperature`／`top_p`／`prompt`／`maxSteps` 的配置读取与传递。不得将这些共享字段推荐为 Pi 已生效的独立模型旋钮。Pi role prompt、tool policy 和 step cap 有其适配实现，不由这些同名字段自动证明。

**Dreamer 输出上限的静态断点：** Pi Dreamer facade 的 `getMaxOutputTokens()` 读取 `dreamer.maxTokens` 并传给 runner；runner 给非 Historian agent 设置 `MAGIC_CONTEXT_SUBAGENT_PROVENANCE_ONLY="1"`；calibration extension 在注册 `before_provider_request` 前 return。因此这条链没有把 `dreamer.maxTokens` 写进真实 provider payload。此为源码与安装 bundle 可复核的实现事实，未运行 mock 或真实请求；真实输出仍受 Pi／Provider 原生限制，不能据此承诺数值。证据：`packages/pi-plugin/src/dreamer/index.ts:531–536,598–619`；`packages/pi-plugin/src/subagent-runner.ts:1400–1421`；`historian-calibration-extension.ts:89–103`（源码分支见第 9 节的安装行号）。

### 3.3 Embedding 的独立配置

| 节级键 | 缺省／要求与行为 |
|---|---|
| `embedding.provider` | `local` 缺省；支持 `local`／`openai-compatible`／`off`／`synapse`；`off` 禁用向量，不等于禁用全文检索 |
| `embedding.model` | local 缺省 `Xenova/all-MiniLM-L6-v2`；**实际实现允许自定义 local model**。openai-compatible 要非空模型名，不要求 `provider/model` chat ID 形式 |
| `embedding.endpoint` | openai-compatible 要非空 base URL；实现去掉末尾 `/` 后 POST `${endpoint}/embeddings`，不要填已含 `/embeddings` 的整条请求 URL |
| `embedding.api_key` | 可选，直接传独立 provider；有值发送 Bearer。不是 Pi `auth.json` lookup；本机引用方法见第 5 节，不复制字面凭据 |
| `embedding.input_type`／`query_input_type` | 可缺省；query_input_type 缺省继承 input_type，passage 使用 input_type |
| `embedding.query_instruction`／`document_prefix` | 前者 string 或 false，后者 string；模型家族有内置 recipe。query-only 改动不重写已有向量；document prefix 改变存储向量身份／重嵌入行为 |
| `embedding.truncate` | 可缺省，作为 provider body 字段及向量身份输入；不是 MC thinking 或输出预算 |
| `embedding.max_input_tokens` | 正整数，缺省保守 512，针对 embedding 输入块；不接 Pi 模型 contextWindow |
| `embedding.local_runtime`／`local_dtype` | runtime 缺省 auto；dtype 可缺省，运行实现缺省 fp32；实际支持 enum 见 schema。改变 dtype 可能改变向量空间，不当作无副作用菜单修改 |
| `embedding.fallback_provider` | Synapse 方法要求明确 local／openai-compatible／off；schema 实际 optional，runtime 对缺失或 subc 不具备时会警告并选 fallback，不以“JSON 校验通过”证明 lane 已可用 |
| `subc.connection_file`／`shadow_embedding.enabled` | Synapse 路由／shadow 需要共享模块 connection 入口；shadow 是另一路镜像向量消费者，不是独立可任意选 chat 模型的角色。部署／vector identity／重嵌入交 MC Owner |

openai-compatible embedding fetch timeout 是实现常量 30000 ms，并有 circuit breaker；schema 没有 timeout knob。local 初始化可创建缓存、锁、加载 native／WASM 并下载权重，不能拿 `ensureEmbeddingModel()` 当纯静态验证；本次没有执行这些入口。Synapse routing 的 discovery 也会访问模块，不是仅 schema 解析。此调查不进入该模块 Owner，不评估 lane 的现役可用性。

证据：schema `:704–883,1340–1344`；`packages/plugin/src/features/magic-context/memory/embedding.ts:58–79,133–187,230–238`；`embedding-openai.ts:70–120,237–267`；`embedding-local.ts:805–881`；`packages/plugin/src/plugin/embedding-routing.ts:173–252`。

检索／重排：本次 schema 和 Pi／shared core 消费者检索未发现独立 `rerank`／reranker 模型配置节。query embedding、混合检索及确定性排名不应虚构成另一个 Provider 配置。`classify-memories`、smart-note evaluation、维护 docs 等用 Dreamer task 路由；不等于 Pi `codemode` 的 classifier model。Rust／Broca／Retina 实验分支属于共享模块 Owner，不扩展成本次 Skill 的跨 Harness 模板。

## 4. 继承、fallback 与 thinking：完整责任链

### 4.1 Harness 选择与预解析

`ModelHarness` 是 `opencode|pi|omp`。Pi 只取 `.pi`；不会因 `.pi` 缺省借用 `.opencode` 的模型或凭据。只有 OMP 有 whole-block `omp ?? pi` 兼容；显式空 `.omp` 仍是权威，不按字段补 Pi。

Pi `validatePiDreamerModels()` 先用 `registry.find(provider,id)` 过滤 entry，不检查鉴权；缓存按 registry 对象＋模型 ID。第一个能找到的 entry 被提升为 primary，其余为 fallbacks，保留各自 qualifier。**registry 认识不等于该进程有 key 或子进程可调用**；同 registry 对象内曾缓存的缺失模型也不能假定目录刷新后立即重算。

Historian 只在有显式 primary 的前提下进入该过滤／提升；未配置 primary 而只有 fallback 并不能启动 Historian。显式 primary 不可用但已有可解析 fallback 时，有效 primary 可以成为该 fallback；所以“Editor 固定主模型”应写成固定**解析后的有效 primary**。

证据：`model-resolution.ts:1,29–35,112–128`；Pi `packages/pi-plugin/src/dreamer/index.ts:136–189`；`packages/pi-plugin/src/index.ts:950–989`。

### 4.2 Historian／Editor

```text
用户/profile 的 historian.pi primary（必要）
  → registry 过滤／可能提升第一个有效 fallback
  → primary 调用 + 输出校验（短暂错误有同模型重试；无效草稿有 repair）
  → 仍失败：配置 fallback entries 按顺序，各自调用后校验
  → 最后：当时主 Session 模型（若存在且未重复）
  → 可用 draft
      two_pass=false：使用 draft
      two_pass=true ：Editor 用有效 Historian primary 再调用
                        成功且校验有效 → editor 输出
                        否则 → 原已验证 draft（不遍历上面的 fallback）
```

- primary 及各候选的瞬态 retry 是每次调用的实现策略；顶层 `historian_timeout_ms` 不是整次 fold 的总时间上限。
- abort 不继续 fallback。provider/auth 失败、空输出或结构无效可能触发不同后续路径，不能统称“角色禁用”。失败被记录、后续有恢复／冷却；`historian.disable=true` 或根本没有 runnable primary 才是禁用／不可运行门禁。
- session last-resort 追加的是 model ID，没有复制母 Session 当前 thinking。切换母 Session `/model` 会改变这个末位候选及主 Session 窗口预算，不改已经配置的 Historian primary／Editor／Dreamer／embedding；修改 Pi 磁盘启动默认值还可能影响未显式 model／thinking 的后续 fresh child，但不等于把所有 MC 角色切换到新模型。
- 该链包含自动 Historian，手动 `/ctx-wrapup`／`/ctx-recomp` 也有各自 bridge：前者向完整 Historian runner 传 current model；后者通过独立 client 把候选与 qualifier 交 runner，不能凭自动路径推断每个手动命令都做相同校准／校验。Skill 不应把这些写库命令当 model resolution 检查命令。

证据：`pi-historian-runner.ts:359–391`，`buildHistorianFallbackChain()`；`:262–357` 同模型 guarded retries；`:1070–1284` repair／fallback／Editor；`context-handler.ts:4370–4410` host chain传递；`packages/pi-plugin/src/commands/ctx-wrapup.ts:443–464`；`ctx-recomp.ts:178–244`。

### 4.3 Dreamer 任务

```text
task primary：dreamer.pi.tasks.<task>.model
  否则 compress-cues 可取 mural.model
  否则 dreamer.pi.model
fallback：任务显式 fallback_models（包括 []）
  否则 dreamer.pi.fallback_models
  → registry 过滤／提升 → shared validated-output retry
  → Pi facade 每个候选生成一次 runner 调用，不再叠加 Dreamer 默认 fallback
```

- 任务 `fallback_models: []` 清空继承链，不是“使用默认链”。没有 Session 模型末位兜底；也没有“遍历所有 Pi enabledModels”策略。
- 普通 timeout／abort／context overflow／step limit／token_budget 属 shared retry 的 non-retryable；auth／provider 错误、空或无效输出可试下一候选。scheduler 对任务失败另有瞬态 retry，不应与模型 fallback 混写。
- **明确配置过 chain 但全部 registry 不认识**：`modelChainUnavailable=true`，executor 返回 `completed` 且 detail 为 `skipped: Pi model chain is empty…`；“completed”并不表示角色请求成功。
- **完全没配 chain**：entries 空时 `modelChainUnavailable=false`；facade 可不传 `--model`，让 fresh Pi child 走自己的 settings／provider default。不是读取母 Session 的当前模型。本次没有运行这个空链分支；建议方法页要求显式 Dreamer primary，避免称其自动继承当前会话。
- 缺省 `dreamer` 块不注册；但人为写一个空 Dreamer 块会触发 schema 的 task defaults（多个 nightly／weekly schedule，不是全空）。若只想配置手动测试，不得误用 `{}` 或仅“模型不存在”当停用方式。`dreamer.disable=true` 才是整个角色停用；`dreamer.tasks.<task>.schedule=""` 只停自动调度，仍可手动触发。

证据：`model-resolution.ts:143–226`；`dreamer/task-config.ts:16–65`；schema `:540–563` 的默认 schedule；Pi `packages/pi-plugin/src/dreamer/index.ts:136–189,568–627`；`dreamer/task-executor.ts:462–467,1430–1455`；`model-suggestion-retry.ts:348–384,690–795`；Pi command `ctx-dream.ts:69–81`。

### 4.4 Thinking 的继承与能力约束

- primary 先保留 entry object 的 `thinking_level`，没有时才取 block 默认。Dreamer task 默认是 task block qualifier → harness 默认；但继承的 model object 本来已有 qualifier 时仍优先，不以另一个默认字段强行覆盖它。
- `mural.model` 是纯字符串，借用执行 Harness 的默认 qualifier，不借用 task-local 默认 qualifier。
- fallback 每条独立；裸字符串 fallback **清除 primary qualifier**。Historian 的 Session fallback 同样裸 entry；之后不传 `--thinking`，交 Pi child 原生偏好解析，不继承母会话当前 level。
- MC 没有一个跨角色 `thinking_level` 全局设置。没有显式 level 时，当前 Pi SDK 使用 per-model preference → settings default →内置 medium；fresh `--no-session` child 不恢复母 Session level。
- 最终 Pi 会按目标 `model.reasoning`、`thinkingLevelMap` 限制实际档位。`clampThinkingLevel()` 不仅可向较低档位退让，也会先寻找向上的可用档位；不能承诺“max 必然就是 max”，也不机械称所有约束都是向下降级。

证据：`model-resolution.ts:96–105,177–214`；`pi-historian-runner.ts:359–391,1160–1170`；`model-suggestion-retry.ts:764–770`；`packages/pi-plugin/src/subagent-runner.ts:1038–1047,2456–2462`；已安装 C1 `@earendil-works/pi-coding-agent/dist/core/sdk.js:109–136`、`defaults.js:1`；`@earendil-works/pi-ai/dist/models.js:681–712`（第 1 节核过与 Web 树字节相同）。

用户已确认保留 `openai-codex/gpt-6.1-sol`、`openai-codex/gpt-6-astra`、`sakiko/codex/gpt-6.1-sol` 的 `contextWindow=500000`、`maxTokens=131072`，minimal 不使用、不调整。本文引用此明确边界而非重新读取现役模型文件，不把这些值列为待同步／待修正事项。

## 5. Provider 与凭据边界

### 5.1 两步配置与 Provider 名称

1. Pi 原生注册表／`models.json`／获准 Provider extension 负责模型 API、端点、metadata 和认证引用。
2. MC 的 `.pi` 角色块选 entry；它不是再登记 Provider 的位置，也没有 `historian.pi.endpoint`、`api_key` 等字段。

Historian、Editor、Pi Dreamer 均经 `PiSubagentRunner` 调用 `pi --print --mode json --no-session` 风格子进程，继承 parent 环境供 Pi 原生 Provider／认证处理，不是 MC 内另建 CPA、AGY 等直连客户端。`pi.subagent_extensions` 可限制子进程扩展发现；这是额外的子进程依赖／信任边界，不是在 model-ops 中顺手改的网络隔离开关。

**Provider alias 需分层核对，不能用一个例子推广所有角色：** shared provider map 将 canonical `openai` → `openai-codex`、`google` → `google-antigravity`（其他 Pi Provider prefix 原样；model ID 后续斜杠保留）。runner 会在特定 translated-provider 缺 key 的非零退出时尝试 canonical form，并可缓存可用 provider spelling。这是 Provider 形式兼容，不是新增模型 fallback。前面的 registry 预过滤却是对声明的 provider/model 作直接 `find()`，不能以“runner 能 alias”证明任一 canonical entry 可通过所有预过滤；应使用目标 Pi 注册表能确认的 ID，再分别核实际 spawn route。普通自定义 Provider 不凭名称猜 alias。

证据：`packages/pi-plugin/src/subagent-runner.ts:924–974,1391–1421,2229–2274,2440–2462`，`run()`／`resolveProviderModelAttempt()`／`isProviderCredentialFailure()`／`buildArgs()`；`packages/plugin/src/shared/harness-provider-map.ts:38–53,74–117`；Pi registry 验证 `packages/pi-plugin/src/dreamer/index.ts:147–171`。此兼容层不授权重登录、OAuth 刷新或凭据迁移。

Embedding 的 `openai-compatible` 则独立用 `endpoint/model/api_key` 调用 embeddings API；任何 chat Provider 已注册／有 auth 都不会自动成为 Embedding 凭据来源。配置成 Synapse 也不是 Pi chat auth 路径。

### 5.2 MC 支持的受控引用与禁止误用

| 所在层 | 实际支持 | 本机安全方法 |
|---|---|---|
| Pi `models.json` | Pi 自己的 `$VAR`／`${VAR}`／`!command` 等 | 已由 `model-ops/references/pi.md` 及 `local-secrets` 定义；只查原串结构，不未经授权执行取钥 |
| 用户级 MC JSONC | `{env:VAR}`，`{file:path}` | 稳定方法优先引用 `{env:MC_EMBEDDING_API_KEY}` 这类变量名，由获准消费者按本机 `local-secrets` 注入；此名字仅为合成示例，不声称现场存在 |
| 项目级 MC JSONC | 不展开 `{env:}`／`{file:}`，原样保留并警告 | 密钥引用放用户 tier；不要把 repo 可读配置当密钥仓 |

MC 替换在 JSONC parse 前发生，值 JSON-escape；env 不存在／为空会替为空串并告警；file 支持绝对路径、相对配置目录、`~/`，会读取文件、trim 并 inline。注释先剥离，避免注释触发替换。`{file:}` 是源码支持，不是本机允许 Agent 读密钥的授权；该支持也不等于 DPAPI 解密或取钥命令执行。`!command` 或 `${VAR}` 若写入 MC 将不能按 Pi 的语义期待其执行／展开。

证据：`packages/plugin/src/config/variable.ts:33–34,79–126,133–192`，`substituteConfigVariables()`；Pi loader `config/index.ts:147–157`。源码没有针对 Voyage／OpenCode Go 环境变量的自动 role lookup；旧文档中的这些名称只可能是实例历史约定，须有确切引用／启动注入链才能生效。

本次没有读取 `auth.json`、`.secrets`、`.env`、认证 Profile、现役 MC JSONC、Session、数据库、请求正文或日志；没有执行任何取钥／OAuth／Provider 请求。若以后需要含密配置的字段快照，先安排不读整份含密文件的获授权受控投影接口，不以“读取后遮盖”代替权限边界。

## 6. 生效机制、静态检查与后续分层验收

### 6.1 Live sampling 不等于所有字段即时生效

源码 `LIVE_RELOAD_CONFIG_PATHS` 和 Owner JSON schema 的 `x-mc-live-reload` 在本次纯文本／JSON 遍历中均为 **48 个独立路径**，missing／extra 均为空。直接与本任务相关的 live 路径为：

- `historian.pi.model`／`fallback_models`／`thinking_level`、`historian.two_pass`、`historian.maxTokens`、顶层 `historian_timeout_ms`。
- `dreamer.pi.model`／`fallback_models`／`thinking_level`／`tasks`、`dreamer.maxTokens`。
- `mural.model`，以及 shared task schedules／部分任务 metadata。

Pi 每 cwd 有 `LiveConfigReader`；轮询文件 metadata／digest，成功 load 后只把上述 live 字段投影到 boot config，随后一次 run／timer tick采用；正在运行的任务保持已经采样的值。解析／加载失败保留 last-good snapshot。不是每次 provider request 都重新读模型文件，也不是修改任意键立即更新全部依赖。

| 改动类型 | 静态实现的生效入口／建议说明 |
|---|---|
| 上述角色模型／fallback／thinking／two_pass／timeout | 后续 run／dream tick 的 polling＋sampling；不要求为这类字段一律重启，但也不能仅凭磁盘已改称当前 run 已用新值 |
| profile 选择／定义 | fresh loader 先重新解析 overlay，再采样允许的 role model 路径；`profile`／`profiles` 本身不是独立 live path。按**产生的实际角色路径**判断，不以 profile 名称或单一 status 标签证明全量更新 |
| temperature、disable、子进程 extension allowlist、非 live 结构 | 不在这份 live allowlist；按 Owner 的 reload／下次完整装载／进程重启边界处理，不承诺即时停用在途任务 |
| Pi `models.json` 注册／原生认证／已安装包 | 是 Pi／部署 Owner 生命周期；`/model` 或 `/reload` 可能刷新／重注册扩展，不是纯静态检查，本次未执行 |
| Embedding | 不在 live role allowlist；但独立 project bootstrap **每次调用先 load 配置**，按文件 fingerprint 缓存 registration，不同于 boot 全局 provider。后续 registration 可能发现改动／重选 lane；不简单写成“只有重启才生效”或“改完立即可用” |

证据：schema `:1557–1606`；`packages/plugin/src/config/live-run-config.ts:6–43`，`sampleLiveConfig()`／`historianRunConfig`／`dreamerRunConfig`；`packages/plugin/src/config/live-snapshot.ts:73–191`，`LiveConfigReader.poll()`；Pi `packages/pi-plugin/src/index.ts:1392–1430,1616–1627`；`packages/pi-plugin/src/embedding-bootstrap.ts:69–153`，`ensureProjectRegisteredFromPiDirectory()`。

### 6.2 不能当静态命令的入口

- `loadPiConfigDetailed(..., false)` 的 `false` 只关闭 runtime globals 更新，不禁止文件读取／凭据替换／raw migration。
- `loadRawConfigFile()` 对用户 flat 模型字段可以写 `.pre-per-harness.bak`、临时候选、再原子 rename 配置；项目只在内存适配。这会复制含密原文件，必须交给获授权维护，不是“读配置”。location migration 在插件初始化另有 moves／marker。
- MC extension 初始化还会打开数据库、登记 project、embedding／Dreamer 后台工作；import 整个包并执行 default factory 不属于隔离 model resolution。
- setup／doctor 可能迁移、写入配置、探测 embedding、下载或调用模型相关端点；Owner README 还明确私有 Fork 不应使用不固定的 upstream `@latest setup` 安装它。
- `/ctx-recomp`、`/ctx-wrapup`、`/ctx-dream`、`/ctx-embed` 都不是 model-only dry-run：有角色请求／数据写入／后台行为，需单独授权与隔离。

证据：Pi loader `config/index.ts:528–531,650–653`；`packages/plugin/src/config/raw-loader.ts:378–490`，`loadRawConfigFile()`；Pi main `packages/pi-plugin/src/index.ts:1048–1085` 之后的初始化；`CONFIGURATION.md:205–228,724` 的 doctor 方法；`packages/pi-plugin/README.md:30–32`。

### 6.3 给以后 Skill 的 Gate 建议（本次没有执行 G1/G2）

| Gate | 建议方法／能证明什么 | 副作用与边界 |
|---|---|---|
| G0 静态结构 | 只读非密方法、固定源码 schema JSON、package metadata、启动路径；对**合成配置**解析 JSONC／校验 visible shape；检查 strict block、role vs task位置、引用原串与 profile merge | 不展开 env／file，不创建 registry/auth，不运行 loader 或 factory。JSON schema 不表达所有 Zod refinement，且不存在性／credential availability 不在 G0 内；现役含密 JSONC本次仍禁读 |
| G1 隔离模型解析 | 使用目标版本 resolver 和 stub `registry.find()`，合成 models／profile／错误输出；分别验证 primary、fallback、task []、Editor failure→draft、entry qualifier、不支持档位、empty chain／all unavailable；后续可查 `model-resolution.test.ts`、`profiles.test.ts`、Pi config／dreamer 的现有 fixture | 必须事先审计 imports／测试入口，把 HOME／USERPROFILE／AgentDir／SessionDir／XDG／APPDATA／LOCALAPPDATA／temp隔离，logger/mock provider不指向现役。不给真实 env/auth，不执行取钥命令；完整 loader 仅对临时无密 fixture 使用，仍可能写迁移产物。纯 stub 不证明真实子进程 auth、provider alias、安装包装载 |
| G2 真实角色调用 | 另行授权后以隔离数据库／合成 Session／指定角色进行真实 Historian、two-pass Editor、目标 Dreamer task、embedding passage/query 验收；报告模型实际 identity、thinking、timeout／fallback、有效结构、usage／工具能力 | Provider计费／网络／OAuth可能变化；Historian会生成摘要并写库；Dreamer可能读写文件／记忆／Git、embedding可能写向量／重嵌入／下载。严格交 Owner 决定目标／预算／回滚；一次主对话 canary 不代表其他 MC 角色成功 |

本次实际只运行了标准库 JSON／文本静态分析、Git 身份／diff 查询、hash及发布成员字节比对；没有 schema runtime import、fixture 测试、SDK装载、服务操作或真实请求。没有创建任何临时文件。

## 7. Hermes 支持边界

`packages/pi-plugin/README.md:5` 明确该 Fork 不引入 Hermes adapter；当前 shared `ModelHarness` 也只有 opencode／pi／omp，源码仓这两个相关 src 子树未找到 Hermes 实现。不能把 `.pi`、Pi registry、Pi child argv 或 Pi `auth.json` 方法直接套给 Hermes；不存在本文可承诺的 `.hermes` 节或对应 MC role fallback 链。

本次只比较该边界，没有进入 Hermes Runtime／适配器源码 Owner或读取其运行配置。下一权威导航为 `S:/Operations/Systems/Hermes.md` → `D:/Hermes/docs/CONTEXT-MAP.md` 及该 Owner规则，再查实际 magic-hermes adapter Owner。Pi协调页 `C:/Users/admin/.pi/agent/docs/decisions/Pi生态升级与Hermes-Magic-Context接入方案.md:42,77–79` 记录的 `magic-hermes v0.3.5@58ea752…`／核心 `0.43.2` 是**规划时快照**，独立源码路径当时尚未确定，不当作现役版本。应由父 Agent在后续具体 Hermes任务按对应 Operations 页面重新定位，不在本调查继续无界展开。

## 8. model-ops 最小接入建议与文档冲突

### 8.1 渐进式导航，不混成跨 Harness 通用模板

共享权威仍为 `C:/Users/admin/.pi/agent/skills/model-ops`，保持 `SKILL.md` 只路由与共同安全边界（现有 `:15–24`）。建议只新增一个 **Pi 层方法页**，例如 `references/pi-magic-context.md`：

```text
SKILL.md 的 Pi 行（短指向）
  → references/pi.md（主对话注册与原生认证）
      仅配置 MC 内部角色时 → references/pi-magic-context.md
  → references/pi-instances.md（仍只存有证据的本机快照）
```

新页最小正文：确定 Pi Harness／AgentDir／XDG与安装版本 → 两步注册／角色选用 → 角色节级表 → profile／task inheritance／fallback及 thinking → 凭据引用差异 → live与有副作用 loader警告 → G0/G1/G2验收 → MC Owner链接。不要要求普通主对话模型任务无条件加载 MC 页，也不要把 MC 作为新的顶层 Harness。

**应吸收的稳定方法：**配置路径和 user/project安全合并、命名 profile与Harness Profile分离、精确 role/task keys、Editor共享／不fallback、Sidekick退役、显式模型链、输出／上下文／timeout的节级区别、Provider注册与MC选用分离、MC引用语法、最小分层验证及实际生效边界。绑定源码／制品版本，版本刷新时重核 Dreamer输出链和provider alias。

**只是实例快照：**本机当前 Artifact路径／hash、XDG根、历史 Historian具体 Provider、Dreamer是否停用、Embedding是否Voyage、实际 schedule／thinking／maxTokens；本次只核安装及启动器的非密部分，角色当前值一律未核验，不填造现值。现有 Pi主对话默认值不应冒充 MC 内部角色值。

**只链接 MC Owner：**折叠调度、数据库／迁移、压缩阈值／token估算、向量 identity／重嵌入／Synapse shadow、权限／后台生命周期、安装／部署／降级。方法页不是实施这些操作的授权，也不复制另一套治理正文。长期权威指向 `CONFIGURATION.md`、`assets/magic-context.schema.json` 和实际 Pi适配实现；本 Record只作证据附件，不作长期配置唯一权威。

### 8.2 冲突清单与采用依据

| 文档定位 | 发现的问题 | 本次采用依据／处理建议（未修改） |
|---|---|---|
| 本机 `docs/extensions/Magic-Context-Settings.md:6,46` | 仍标 `0.44.3-uika.3`／旧安装目录 | 启动器 `:204`＋现场 `.4` metadata／24文件字节比对；可称“入口已选／已安装 `.4`”，不代替进程已装载证明 |
| 同页 `:13,57,84` | 将 Sidekick列为现役模型消费者／Pi认证链 | 当前源码 `packages/plugin/src/config/removed-agent-config.ts:1–45` 和安装 `dist/index-71mgwxnm.js:26154`；后续说明应移为历史，不再提供配置入口 |
| 同页 `:13,55–56` | Historian具体glm、空fallback、Dreamer Go V4F和空schedule写成当前值 | 本次禁读含密现役MC JSONC，无法确认；不得复制到新Skill当现值。Editor不进fallback的**方法结论**仍有当前源码支撑，但措辞须包括registry提升后的有效primary |
| 同页 `:83–84` | VOYAGE／OPENCODE_GO环境来源与注入承诺 | 当前启动器未发现这两个名称的注入；MC变量替换没有Provider专属自动lookup。只保留为旧时点约定，实际引用／进程环境未核；不查钥匙弥补快照 |
| Owner `CONFIGURATION.md:482–490` | “无fallback时绝不跳未配置模型”泛化句，与该页前述 Historian session-last-resort和Pi空Dreamer链不完全一致 | 采用当前resolver／runner／facade行为；写清显式primary gate、Session候选仅Historian、空Dreamer链是child default而非母Session继承 |
| Owner `CONFIGURATION.md:493–508,598,651` | shared AgentConfig metadata可能被误当全部Pi有效旋钮，包含maxTokens | schema只证可解析；采用适配消费链，特别标明Pi Dreamer calibration提前return；不能将OpenCode passthrough承诺套给Pi |
| Owner schema `magic-context.ts:726–727`、`CONFIGURATION.md:688–728` | local model被描述为ignored／固定默认，实际local路径采用用户model | `EmbeddingConfigSchema` transform `:844–849`、provider `embedding.ts:61–78,151–158`；方法页说明源码可支持且版本绑定，不改真实embedding配置 |
| Owner schema `:720–722` | 文案称Synapse fallback_provider required，但字段optional | routing `embedding-routing.ts:219–236`允许缺失并警告fallback；静态schema通过不能称lane可用。建议方法要求显式字段并链接模块Owner |
| `packages/pi-plugin/README.md:69` | 配置链接指上游master，未来可能漂移 | 本机私有Fork方法首先采用安装相符的Owner HEAD／schema／实现，不以线上latest覆盖冻结制品 |

本文不改上述文档、Skill或任何配置；也不顺手修复所发现的实现断点。

## 9. 安装 bundle 关键分支与可复核证据索引

安装根固定为第 1 节的 `.4` 包根。以下是现场文本核对的符号／分支行号，不是执行结果：

| 安装文件及行号 | 对应行为 |
|---|---|
| `dist/index-71mgwxnm.js:2125–2129` | CortexKit user/project path helpers |
| 同文件 `:7474–7475,7565–7568,7599` | local默认模型／Pi thinking enum／Pi strict harness blocks |
| 同文件 `:7958` | live路径列表；源码schema另外按48路径核对 |
| 同文件 `:25751` | `resolveConfigProfile()` |
| 同文件 `:26052` | `loadRawConfigFile()`，迁移不是纯只读 |
| 同文件 `:26154` | `stripRemovedAgentConfig()`，Sidekick删除／忽略 |
| `dist/index.js:17153` | `validatePiDreamerModels()`，registry过滤与有效primary |
| 同文件 `:17402,17421` | Dreamer按task attempt抽取model、传maxOutputTokens |
| 同文件 `:15941` | 非Historian子进程 provenance-only 标记 |
| 同文件 `:24300,24399` | Historian fallback构建／输出预算 |
| 同文件 `:24666,24692,24779` | Historian primary／repair／Editor仍使用historianModel；候选循环另取candidate |
| 同文件 `:37898` | `resolveHistorianFromConfig()` |
| `dist/historian-calibration-extension.js:16,66–72` | payload校准函数；Dreamer在before_provider_request注册前return |

关键源符号清单（版本统一为 `3ec101758cc9922db08972ee798de2e7d4948954`，且上述产品树相对制品来源 `9983e4ab…` 无提交差异）：

- `packages/plugin/src/config/schema/magic-context.ts`：entry／Harness schemas `:182–373`；profiles `:399–468`；task schedules `:470–623`；roles `:625–700`；embedding `:712–883`；live policy `:1557–1606`。
- `packages/pi-plugin/src/config/index.ts`：paths／substitution `:94–157`；`mergeRawConfigs()` `:270–291`；`loadPiConfigDetailed()` `:528–697`。
- `packages/plugin/src/config/profiles.ts:41–106`：`resolveConfigProfile()`。
- `packages/plugin/src/shared/model-resolution.ts:112–226`：Historian／Dreamer task resolution。
- `packages/pi-plugin/src/index.ts:950–1025`：`resolveHistorianFromConfig()`；`:1398–1430` liveReader；`:1616–1627` dream sampling。
- `packages/pi-plugin/src/dreamer/index.ts:136–189,531–627`：registry与Pi facade。
- `packages/pi-plugin/src/pi-historian-runner.ts:262–391,550–570,1070–1284`：retry／fallback／budget／Editor。
- `packages/pi-plugin/src/subagent-runner.ts:924–974,1038–1047,1391–1421,2229–2274,2440–2462`：entry qualifier／child env／Provider alias／argv。
- `packages/pi-plugin/src/historian-calibration-extension.ts`：`calibrateHistorianProviderPayload()`，`:22–75`；provenance-only／hook branch `:89–103`。
- `packages/pi-plugin/src/embedding-bootstrap.ts:69–153`：project registration独立重读。

## 10. 已执行验证、未核验事项与写入回执

已执行：Operations／Owner规则与方法文档阅读；Git status／HEAD／产品树diff；metadata与launcher静态读取；源码和bundle关键分支检查；tgz SHA与24文件字节一致性；源码JSON schema的48条live标记一致性；当前SDK默认／thinking代码字节对照。本次没有 import／运行 MC loader、fixture、setup／doctor、构建／安装、reload、服务停启或真实Provider请求。

未核验：真实MC角色模型／profile选择／fallback／thinking／schedule／embedding provider；秘密引用实际可用性；Pi registry现场完整目录及认证；活进程实际装载；新值采样／在途切换；真实Historian／Editor／Dreamer／Embedding请求及输出限制；Hermes adapter现版本／实现。下一步应先由父Agent将稳定方法吸收到Pi分层页并审核上表冲突；如需补实例快照或runtime验收，独立确认安全投影及操作授权。

唯一获准写入是本文，未暂存、commit、push、修改产品代码、测试、依赖、Skill、现役配置或既有文档；无临时文件需清理。续接及收口时既有改动文件 SHA-256 均为 `7cf6581544bacc6ba4eaabbdd1fa36e7f373215fb1dd6993dfe398babf3d6574`，未变化。

终核回执（2026-10-08）：80 处显式源码／安装文件行号引用的文件及范围边界检查通过，无越界或未定位的同名路径；独立文本检查无 trailing whitespace，恰有一个末尾换行。`git diff --check` 返回 0。由于本文尚未暂存，另外在 Git Bash 下执行 `git diff --no-index --check -- /dev/null <本文>`：返回 1（新增文件 diff），只有既有 `core.autocrlf` 的 LF→CRLF 提示，无 whitespace 诊断；同一 no-index 目标用 `--numstat` 证实是 `nul => docs/research/2026-10-08-Record-MagicContext模型配置与model-ops接入调查.md`，不是缺失路径。最终工作树仅多出本文 `??`，原执行页仍为原有 ` M`；无暂存文件。本次调查收口后本文作为冻结时点记录保留，不替代当前配置权威。
