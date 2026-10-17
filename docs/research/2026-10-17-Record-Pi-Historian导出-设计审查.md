# Pi Historian 导出设计独立审查

日期：2026-10-17。来源：advisor `01a14a7f-8f02-76c8-8e3a-a30498b32d05` 的完整审查输出。

审查输入：`docs/specs/pi-historian-export.md`（413 行版本），MC `develop` HEAD `0894f29937983de9b5fd8d37c862a3282f4b0aa8`，产品代码尚未修改。用户条件授权：advisor 审查通过后可开始实现。结论为**通过，按报告收敛 D1/D6 后实施**；未授权安装、reload、真实导出或真实 Provider 验收。正式设计负责吸收结论，本记录不是第二份现行规格。

以下保留完整审查报告，收尾时仅将一处 Markdown 硬换行改为等价反斜杠语法，文字与顺序未改。报告中的 MC 相对路径基准为本仓；Web 绝对根为 `D:/Pi/Extensions/pi-web`；SDK 绝对根见正式设计来源索引。

Subagent 01a14a7f-8f02-76c8-8e3a-a30498b32d05 completed.

## 结论

**通过，可按下述建议收敛后的范围实施。**\
不是原样接受当前草稿：**D1 的名称取法、D6 的诊断字段省略应调整**；其余 D 项可以作为局部实现默认，不必逐项再交用户裁决。

已完整阅读设计 413 行，核对 MC 基线 `0894f299…`、相关源码及宿主公开接口。全程只读，未修改文件、写 Record、访问真实业务数据或运行服务；工作树仍仅该设计未跟踪。

以下 MC 路径相对 `D:/Pi/Extensions/magic-context`，Web 路径相对 `D:/Pi/Extensions/pi-web`；SDK 指设计  所列 C1 安装根。

## 必须收敛的两点

### 1. P2：D1 的“仅使用内存可见名称”确实违反 C5

**触发条件：** 已运行的 Web 会话，在侧栏完成重命名后执行导出。

Web PATCH 另开 SessionManager 写入名称，没有更新运行实例；运行实例的 `getSessionName()` 仍从自己的内存数组读取。因此，不是笼统的“可能滞后”，而是存在明确的不兑现路径。

证据：

- Web `app/api/sessions/[id]/route.ts:188–192`
- SDK `dist/core/session-manager.js:926–937`
- 设计 `docs/specs/pi-historian-export.md:286–288`

**范围内有解，不需要修改 Web/Core，也不应让用户改用 `/name` 来迁就实现：**

1. 从当前命令上下文捕获 `sessionId`、`cwd`、`getSessionFile()` 和内存名称。
2. 已有落盘文件时，**只读取该精确路径**，提取最后一个 `session_info` 的名称；空名称按原生语义表示清除。
3. 尚未落盘或纯内存会话使用内存名称。其他读取错误报告根因，不静默冒充未命名。
4. 不扫描目录、不猜“最近会话”，不修改运行实例，也不把消息正文纳入产物或反馈。

公开契约已经支持这条路线：

- `ReadonlySessionManager` 包含 `getSessionFile()`：SDK `dist/core/session-manager.d.ts:178`
- 包入口公开导出纯解析器 `parseSessionEntries`：SDK `dist/index.d.ts:21`
- 该解析器只解析字符串、不写文件：SDK `dist/core/session-manager.js:91–107`
- MC 已有相同公开解析路线的使用先例：`packages/pi-plugin/src/dreamer/pi-session-api.ts:354–371`

可以逐行处理，只保留名称元数据，不必保留整个 transcript 对象。

**需要明确修改 D1：** 撤掉“完全不重新读取 Session 文件”的建议限制。这里读取的是当前会话的确定路径，不是绕过身份归属猜文件；不导出原始聊天的产品边界仍然成立。没有发现公开的“刷新运行实例名称”接口，但实现导出并不需要刷新运行实例。

不要改用 `SessionManager.open()`：它包含加载迁移／重写路径；内部 `loadEntriesFromFile()` 还可能补写换行，不适合作为只读取名入口。证据为 SDK `session-manager.js:325–368,717–725`。

### 2. P2：D6 省略诊断原文，收益不足且实质损害排障

**触发条件：** 导出失败尝试后，需要区分覆盖校验失败、模型错误、空输出或其他根因。只有 `hasError: true` 无法回答原因。

证据：

- `packages/plugin/src/features/magic-context/storage-historian-runs.ts:11–13,35–36`：遥测明确用于调试，并保存失败／noop 原因。
- `packages/plugin/src/hooks/magic-context/compartment-runner-recomp.ts:494–513`：终止失败将具体校验错误写入 `failureReason`。
- `packages/plugin/src/features/magic-context/subagent-token-capture.ts:139–168`：保存任务及处理后的错误描述。
- 设计 `pi-historian-export.md:171` 提议主动删除这些信息。

“字段可能敏感”不足以支持这里的删除：这是用户主动写入本地的历史导出，摘要本身也可能敏感，且没有自动分享行为。省略错误文本既不能使导出成为脱敏报告，又丢失了运行记录最有用的信息。

**建议默认直接保留数据库原值：**

- `failureReason: string | null`
- `error: string | null`
- `task: string | null`

删除可由这些字段推导的存在标志，更新 `diagnosticTextIncluded`。保留的是**已存诊断**，不承诺完整异常链或原始 Provider 响应，也不额外读取响应档案。

这是撤回未经确认的输出限制，不是新增日志采集能力；无需增加开关、脱敏框架或确认弹窗。

## 其余设计判断

### 可执行性与快照：成立

- 当前实例数据库可直接传入命令：`packages/pi-plugin/src/index.ts:1185–1190`。
- 显式 `.deferred()` 正确且必要；包装器的可写连接默认是 IMMEDIATE：`packages/plugin/src/shared/sqlite.ts:215–280`。
- 三组 SELECT 放在同一同步事务内，事务结束后再处理文件，足以获得一致的已提交快照。**不需要等待 Historian，也不需要额外锁或第二条数据库连接。**
- 独立读取三组记录、不用 INNER JOIN、无 LIMIT 的方案正确。现有调用列表 helper 的截断及缺少 harness 条件都不适合直接复用：`storage-subagent-invocations.ts:155–181`。
- `factsByCategory` 必须保留所有键；存储器实际也把 `facts_promoted`、`events_published` 放在其中：`storage-historian-runs.ts:100–104`。

### 正常空值、历史数据：不要“修复”或过滤

接受保留 nullable 字段、空串、无调用外键、未关联 Editor、`upgrade`、`rebaseStatus` 和全部档位。

另一个已证实的正常场景是**全空边界标记**：`persist-filtered-noise.ts:31–45` 会保存标题、正文和各档位全空的 compartment。它不是损坏数据：

- JSON 保留；
- Markdown 不补造摘要或提示；
- 计数按实际数组行数，不套用注入端的过滤条件。

不需要旧 schema 猜测、缺列兼容或额外数据修复；已有数据库装载负责 schema。

### 文件与反馈：当前克制程度合适

接受本地毫秒时间目录、碰撞报错、真实路径错误原样报告、部分产物保留，以及两文件完成后才报成功。

实现上，**独占创建最终时间目录**即可兑现不覆盖；不必叠加多轮存在性检查、锁服务、事务式目录交换或自动回滚。

现有状态发送器确实是非模型反馈，并已有生命周期信号：

- `packages/pi-plugin/src/commands/pi-command-utils.ts:214–265`
- `packages/pi-plugin/src/index.ts:1294–1295,2735–2737`

因此直接复用，不改成 `sendMessage`。Web 文件列表没有排除 `.pi`，且不依据 `.gitignore` 隐藏目录；现有下载入口可复用。对应 Web `app/api/files/[...path]/route.ts:31–35,634–640`、`components/FileExplorer.tsx:398–432`。

## 主 Agent 可直接采用的最小默认

1. **D1：** 精确当前文件的最新名称元数据；未落盘用内存名；未命名用 `未命名`，仅做必要文件名转换。
2. **D2/D6：** Markdown 完整 P1／平铺 content；JSON 三组完整记录及已存诊断原文，不重建或推算缺失数据。
3. **D3：** 本地毫秒目录；独占创建；碰撞及路径限制报错，不截短、不重试、不覆盖。
4. **D4/D5：** 现有非模型回执；空结果照常输出；失败不假成功、不自动清理。
5. **D7：** 不修改 Git 配置，只在使用说明提示忽略导出目录。
6. 新命令限定 Pi 范围；共享入口还服务 OMP，**不要因新增 SDK 运行时 import 破坏其装载**，也不要顺势扩展 OMP 功能。

## 验收重点

无需重做整份验收方案，重点补紧：

- **侧栏等价的独立写名后，旧运行实例立即导出新名**；同时覆盖清空名称、未落盘会话。
- 超过 5000 条、跨 Session／harness、无关联运行记录以及全空边界标记不丢失。
- 三集合快照一致，导出不改 MC 数据或源 Session 文件，不调用模型。
- 诊断文本原值保留；第二文件失败不报成功；reload 后不向错误实例发送回执。
- 名称读取路线使用合成 Session 文件验证，不以静态判断冒充运行通过。

**最终裁决：通过，可按上述收敛后的范围实施。主 Agent 可更新当前设计正文并开始实现；此结论不包含安装、reload、真实导出或模型请求授权。**
