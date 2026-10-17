# Pi Historian 导出设计：`/ctx-export`

日期：2026-10-17；源码验证更新：2026-10-18。状态：**Advisor 审查通过，源码已实现，本功能定向离线验收通过；原仓全量 raw lint 仍受既存 CRLF 问题阻塞，未构建或部署**。

用户已条件授权“审查通过后开始实现”；本轮 Advisor 明确通过，主 Agent 采用本节及 §12 的最小默认。授权包含源码、合成数据测试和离线检查，不包含构建制品、安装、reload、真实导出或 Provider 请求。本文是本功能的设计正文；本机治理仓的 `IDEAS.md` 只保留简述与指针。

本文区分三种口径：

- **C（已确认）**：用户已明确接受的产品行为。
- **F（已核实事实）**：在本节所列源码／制品基线下静态核实，不冒充运行验收。
- **D（实施默认）**：原设计建议经本轮 Advisor 审查收敛后由主 Agent 采用，不伪装成用户逐字段指定的产品裁决。

## 1. 目标与边界

用户在当前 Pi／Pi-Web 会话中执行一次 `/ctx-export`，无需手填 Session ID、数据库或输出路径，即可获得本会话**当前仍保存在 MC 中的 Historian 摘要及运行记录**。

“导出全部”指该会话在当前数据库中仍保留的相应记录，不是：

- 当前上下文窗口内经预算、衰减选择后的摘要片段；
- 原始聊天、工具结果或尚未被 Historian 处理的最近对话；
- 每次 Historian 的完整 prompt、response、Thinking 或草稿；
- 已被 `/ctx-recomp` 替换的所有旧摘要版本。

首期不新增独立 Extension、CLI、模型 Tool、HTTP 服务、Web 页面或配置项；不修改 Pi Core／Pi-Web。此前独立 Shell 导出脚本方案不作为首期交付要求。

### 1.1 设计基线

| 对象 | 基线 |
| --- | --- |
| MC 源码 | `develop`，`0894f29937983de9b5fd8d37c862a3282f4b0aa8`；设计起点产品源码干净，实施审查前仅本文未跟踪 |
| MC Package | `@uika0114/pi-magic-context@0.44.3-uika.4`；上述 HEAD 的文档提交不代表新增产品能力 |
| Pi | Package peer／开发基线 `1.0.0`；本机嵌入宿主为固定 C1 `1.0.0+uika.1` |
| Pi-Web | 静态核对 `@uika0114/pi-web@0.9.3-uika.10` |
| 仓库开发工具 | 根 `packageManager` 固定 `bun@1.4.2` |

当前 `.4` 制品没有 `/ctx-export`。新增命令的版本、构建、部署及现役验收在实现后另行安排，本文不指定发布版本、不签交付通过。首期验收面向 Pi／Pi-Web；不扩大 OpenCode／OMP 适配或兼容承诺。

## 2. 已确认的产品规则

| 编号 | 已确认行为 |
| --- | --- |
| C1 | 主要入口为 MC 内置 `/ctx-export`，自动导出调用它的当前 Session。 |
| C2 | 默认根目录为当前会话工作目录下的 `.pi/historian`，不是 Git 根目录或用户级目录。 |
| C3 | 会话目录以名称在前、完整 Session ID 在后：`<Name>_<SessionID>`。 |
| C4 | 每次导出单独放入 `<导出时间>` 子目录。 |
| C5 | 会话改名后按新 Name 生成新目录；旧目录和旧产物不搬动、不改名、不清理。 |
| C6 | `history.md` 只包含摘要；`history.json` 包含摘要与 Historian 运行记录；不再另生成 CSV。 |
| C7 | 只导出已有数据，不自动运行 Historian、flush、wrapup 或 recomp。 |
| C8 | 导出不因此调用模型、产生模型费用或改写 Historian 历史。 |
| C9 | Markdown 不附加冗余的导出元信息、范围说明或提示注释，不为说明导出行为而打断摘要阅读。 |

C5 通过 D1 的精确当前 Session 文件元数据读取兑现；不使用可能滞后的内存名称掩盖侧栏改名。

## 3. 已核实的机制与限制

### 3.1 会话身份与数据库

**F1**：Pi 公开的 `ExtensionCommandContext` 提供 `cwd` 和只读 SessionManager；后者有 `getSessionId()`、`getSessionName()`、`getSessionFile()`。会话身份与精确文件路径直接来自当前上下文；名称按 D1 提取最新元数据，不从消息正文猜名称、不扫描目录或查询 Web 私有状态。

**F2**：MC 工厂已经持有当前实例实际采用的数据库。新命令应复用该句柄，不重新解析本机 Profile，不把通用默认 `context.db` 当成当前实例的库，也不在导出时调用可能初始化／迁移的数据库入口。

导出按 Session ID 与现有 Pi 数据归属 `harness='pi'` 取数，不依赖 Git 项目身份、memory 是否启用、Historian 模型是否可用或 compaction 是否开启。已有 MC 扩展及数据库必须正常装载；不新增扫描其他库的恢复分支。

### 3.2 摘要不是四段正文

**F3**：v2 `P1–P4` 是同一段历史的不同详略表述，**P1 最完整**，并非需要依次拼接的四段。当前解析器将 `content` 写为 P1；存量平铺格式则直接保存 `content`。

日常注入会按预算和衰减选择更短档位，甚至省略某条摘要。导出不能直接拿 `<session-history>` 缓存或调用预算衰减渲染，替代完整已保存数据。

### 3.3 两种运行记录

**F4**：

- `historian_runs`：一次处理／发布尝试的状态、消息范围与产出数量；可以没有对应模型调用。
- `subagent_invocations`：子调用的角色、模型、耗时与 Token 等；包含 producer、Editor、recomp 等不同记录。

二者不是严格一一对应。空调用 ID 不等于零 Token 的成功调用；没有运行记录也不能反推“历史上从未尝试”，因为现有遥测为 best-effort。调用遥测的条数也不是 Provider 实际 HTTP 请求次数，不能据此推算真实请求总量。

现有 `getSubagentInvocations()` 默认为 500 条，且上限为 5000 条。它适合列表，不适合本次全量导出；不能复用后静默丢掉更早记录。

### 3.4 名称与侧栏显示名

**F5**：原生 `getSessionName()` 从当前 SessionManager 内存中的最新 `session_info` 取名。Pi-Web 侧栏重命名确实写入原生 `session_info`，但通过另开的 SessionManager 写入，**已运行实例不会因此自动更新自己的内存数组**。`/name` 路径则更新当前运行实例。导出必须读取精确当前文件的最新名称元数据，不能要求用户改用 `/name` 迁就导出实现。

未命名时，侧栏使用首条消息／ID 的显示回退，不等于存在已保存 SessionName。命令不得读取首条用户正文或调用模型来造目录名。

### 3.5 网页反馈

**F6**：MC 已有 `createCtxStatusSender()`：使用 `appendEntry("ctx-status")` 保存非模型状态，并走现有 RPC 通知／面板。可以只显示路径和条数，不触发模型，也不把导出正文放入模型上下文。

`pi.sendMessage(..., { triggerTurn: false })` 虽不立即发起模型请求，其正文仍会进入后续模型上下文，不能当成“模型不可见”的替代方案。

现有状态通知／面板不走聊天 Markdown 的文件链接处理，因此本设计不承诺通知中可点击下载。Web 文件树允许显示 `.pi`，已有浏览、预览和下载能力；可从工作目录下进入导出目录取文件，不需要 MC 硬编码 Web 私有路由。

## 4. 命令与执行流程

### 4.1 入口

```text
/ctx-export
```

首期零参数。纯空白按无参处理；非空参数显示用法且不生成文件。不增设 `--session`、`--db`、`--out`、筛选、条数或 Token 上限。

处理函数通过 Pi 公开 API 捕获 `sessionId`、内存名称、精确 Session 文件路径与 `cwd`，再按 D1 解析名称；数据库由 MC 注册点传入。**不得在模块加载时捕获某个会话 ID／cwd，供其他 Web 会话共用。**

### 4.2 流程

1. 解析零参数调用，捕获当前会话的普通元数据；只读扫描精确 Session 文件的 `session_info`，取得最新名称。未落盘／纯内存会话采用内存名。
2. 名称读取结束后，用当前 MC 数据库执行一次同步、只含 SELECT 的 **DEFERRED 事务**，取得 §5 的三个集合。
3. 事务结束后，才执行序列化及异步文件写入；不得跨文件 I/O 持有数据库事务。
4. 根据捕获的 cwd／名称／ID／导出时间创建新目录，生成两份文件。
5. 两份文件均写入成功后，发送路径与条数回执；不发送摘要或运行诊断正文。

“只读”指不修改 MC 被导出的业务数据，不是声称既有连接本身具有只读权限。现有可写连接的默认事务为 IMMEDIATE，必须显式使用 `.deferred()`，不为读取抢占写者锁。事务内不执行迁移、checkpoint、cache 清理或任何修复。

复用宿主已有命令调度，不新建繁忙门禁、队列或等待 Historian 的轮询。handler 执行时读取已提交快照；尚未落库的在途任务结果不纳入，也不等待其完成。

## 5. 数据快照与 JSON 契约（D2／D6）

### 5.1 读取集合

所有查询绑定 `sessionId`、`harness` 参数，显式投影导出字段；不接收用户 SQL，不使用列表查询的 LIMIT。

| 集合 | 范围与顺序 | 保留内容 |
| --- | --- | --- |
| `compartments` | 当前 `session_id`＋`harness='pi'`；`sequence ASC, id ASC` | ID、序号、起止 ordinal／message ID、标题、`content`、P1–P4、importance、episode type、legacy、rebase status、保存时间 |
| `historianRuns` | 同会话／harness 的全部现存尝试；`created_at ASC, id ASC` | ID、调用外键、run kind、status、failure reason、处理范围、产出 compartment ID 范围、facts／events 数量与全部分类计数、importance、discarded-last／legacy、时间 |
| `invocations` | 同会话／harness，角色为 `historian`、`historian_editor`、`recomp`；`started_at ASC, id ASC` | ID、角色、provider／model、task、error、开始／结束时间、状态、各 Token 计数、parent invocation ID |

包含存量 `upgrade` run kind，不因相关命令退役而删除旧遥测。不要只沿 `historianRuns.subagentInvocationId` 做 INNER JOIN，否则会丢掉无调用尝试或未关联的 Editor／失败调用。原有外键保持原样；不修复断链、不补造调用、不按当前模型猜历史模型。

不导出 embedding BLOB、原始消息、tag／source content、cached M0、项目记忆、笔记、session facts 正文、日志、认证／配置文件或独立模型请求响应存档。facts／events **数量**属于运行元数据，不代表一并导出其正文。

### 5.2 顶层结构

以下为本轮实施采用的导出格式；尚未发布或部署：

```ts
interface HistorianExportV1 {
  format: "magic-context.historian-export";
  schemaVersion: 1;
  exportedAt: string; // ISO 8601 UTC；导出动作时间，不是数据库 LSN
  session: {
    id: string;
    name: string | null; // D1 解析结果，不是文件名转换后的值
    cwd: string;
    harness: "pi";
  };
  scope: {
    history: "currently-persisted";
    rawTranscriptIncluded: false;
    providerPayloadsIncluded: false;
    diagnosticTextIncluded: true; // 保留已存诊断，不额外采集响应或日志
  };
  counts: {
    compartments: number;
    historianRuns: number;
    invocations: number;
  };
  compartments: CompartmentExport[];
  historianRuns: HistorianRunExport[];
  invocations: HistorianInvocationExport[];
}
```

行对象采用显式 camelCase 字段，与上表及 §5.3 一一映射。两份产物使用 UTF-8、无 BOM；生成的结构换行使用 LF，JSON 为两空格缩进。JSON 中保存的正文字符串按原值保留，不额外归一化其内部换行。P1–P4 的 null／空字符串、结束时间与外键的 null 均如实保留；不得把缺失信息改成成功、零耗时或已知模型。分类计数 JSON 按现有格式解析，保留全部键；遇到真实解析／查询错误则报告根因，不吞错换成空集合。

`counts` 从三个数组直接得到，不另查另一时刻的总数。Token 使用数据库既有列名对应的计数，不推算价格／费用，也不把缓存计数重复合成为“总输入”。不做静默截断或预算衰减。

**D6：原值保留已存的 `failure_reason`、`error`、`task`，分别导出为 `failureReason`、`error`、`task`。** 不另造存在标志、不为本地导出新增脱敏开关或确认弹窗；这些是既有诊断，不代表完整异常链、原始请求或响应档案。错误字段可能含路径或响应片段，产物不是脱敏报告；本命令不因此增加日志／响应采集。

### 5.3 行字段

以下字段为 D2／D6 采用的格式；`number` 时间字段保留数据库 epoch milliseconds。存储标志 `legacy`／`discardedLast` 保留原数值，诊断文本与 null 如实保留。

```ts
interface CompartmentExport {
  id: number;
  sequence: number;
  startMessage: number;
  endMessage: number;
  startMessageId: string | null;
  endMessageId: string | null;
  title: string;
  content: string;
  p1: string | null;
  p2: string | null;
  p3: string | null;
  p4: string | null;
  importance: number;
  episodeType: string | null;
  legacy: number;
  rebaseStatus: string;
  createdAt: number;
}

interface HistorianRunExport {
  id: number;
  subagentInvocationId: number | null;
  runKind: "incremental" | "recomp" | "partial-recomp" | "upgrade";
  status: "success" | "failed" | "noop";
  failureReason: string | null;
  chunkStartOrdinal: number | null;
  chunkEndOrdinal: number | null;
  unprocessedFrom: number | null;
  compartmentsProduced: number;
  compartmentIdMin: number | null;
  compartmentIdMax: number | null;
  factsEmitted: number;
  factsByCategory: Record<string, number> | null;
  eventsEmitted: number;
  importanceMin: number | null;
  importanceMax: number | null;
  importanceAvg: number | null;
  discardedLast: number;
  legacy: number;
  createdAt: number;
}

interface HistorianInvocationExport {
  id: number;
  subagent: "historian" | "historian_editor" | "recomp";
  providerId: string | null;
  modelId: string | null;
  startedAt: number;
  endedAt: number | null;
  status: "completed" | "failed" | "aborted" | "timed_out" | "empty";
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  error: string | null;
  task: string | null;
  parentInvocationId: number | null;
}
```

顶层 `invocations` 的元素类型为 `HistorianInvocationExport`。三个行对象都不重复写入已由顶层限定的 Session ID／harness；数据库 ID 和外键不重编号。

## 6. Markdown 契约（C9／D2）

`history.md` 是纯阅读稿，按 `sequence` 升序，只生成会话标题、每条摘要的标题及其正文：

```markdown
# <会话名称>

## <摘要标题>

<摘要原文>

## <摘要标题>

<摘要原文>
```

不另加导出时间、摘要段数、序号、消息范围／ID、保存时间、路径、模型、Token、运行流水或失败清单；不加范围说明、提示语、脚注、YAML 元信息或额外分隔线。这些技术元信息按 JSON 契约保留，不重复写进 Markdown。

上述限制针对**导出器额外生成的内容**。原摘要中已有的日期、说明、引用、列表、标题和代码块照原样保留，不按关键词清洗或删除历史。生成的 H1／H2 对名称、标题字段仅做必要单行化与 Markdown 转义；JSON 保留解析后的名称与标题原值，不处理摘要正文自带标题。

正文 v2 采用完整 P1，存量平铺记录采用 `content`；不拼接 P1–P4，不按年龄或 Token 预算降档，不重新生成、裁剪、翻译或总结。JSON 保留全部档位、序号、范围、时间与标记；保存时间不冒充原始对话发生时间，`rebaseStatus` 原样保留，不在导出中重定位或修复。

## 7. 目录与文件名（C2–C5；具体转换为 D1／D3）

```text
<当前调用会话的 cwd>/
└─ .pi/
   └─ historian/
      └─ <Name>_<完整 SessionID>/
         └─ <导出时间>/
            ├─ history.md
            └─ history.json
```

路径基准是服务器上的 `ctx.cwd`，不是浏览器下载目录、Git 根或启动服务时的 cwd。不同 Session 即使同名也由完整 ID 区分；命令不扫描旧目录、维护名称索引或迁移旧产物。

采用以下默认：

- 未命名用 `未命名`；原名在 JSON 中保留为 null，不从首条用户消息取名。
- 只对 Name 路径组件做必要转换：保留中文，将路径分隔符、Windows 文件名禁止字符／控制字符替换为 `_`，处理末尾点／空格；转换后为空同样用 `未命名`。
- 不增设任意的名称长度 setting，不为了预防未知规模自动截短名称；实际路径限制失败时报告文件系统根因。
- 导出时间使用服务器本地 `YYYY-MM-DD_HH-mm-ss-SSS`，JSON 时间使用 UTC ISO；毫秒是文件名格式，不是次数／速率限制。
- 每次创建新时间目录，不覆盖已有目标。名称碰撞直接报告已有目录，不清空它、不自动搬移历史。

### 7.1 精确文件名称读取（D1）

捕获当前 `getSessionFile()` 的精确路径，只读逐行处理该文件，用公开纯解析器 `parseSessionEntries` 提取最后一个 `session_info` 的名称；空名称按原生语义清除。消息条目不保留、不纳入导出快照、日志或回执，不从消息正文生成名称。

纯内存会话或文件尚未创建（ENOENT）采用捕获的内存名称；已落盘文件以其中的名称元数据为准，没有名称则使用未命名规则。其他读取错误保留根因，不降级成未命名。只持有当前行及名称，不把全量 transcript 留在内存中。

只使用精确当前文件，不扫描目录、不猜最近会话、不修改运行实例；不调用可能迁移、改写或补换行的 `SessionManager.open()`／内部文件加载器。SDK 纯解析器在 Pi 命令执行时惰性取得，不以新增 SDK 运行时顶层 import 破坏 OMP 装载。内容始终按捕获的 Session ID 从 MC 读取。

## 8. 状态、空结果与失败（D4／D5）

### 8.1 结果回执

复用 `createCtxStatusSender()`，成功时显式使用 `rpcDisplay: "notification"`：

```text
Historian 已导出：摘要 N，处理记录 R，子调用记录 I
目录：.pi/historian/<Name>_<SessionID>/<导出时间>/
文件：history.md、history.json
```

只携带目录、文件名和计数。禁止把导出正文塞进通知、日志、`details` 或 `sendMessage`；不为“显示链接”污染模型上下文。

既有状态反馈会记录非模型 custom entry／操作日志；这是允许的**回执副作用**，不属于修改 Historian 数据。通知不是聊天消息，不承诺刷新后仍重放。未原生落盘的空 Session 也不应为保存回执而被强制创建 Session 文件。

Pi-Web 用户可从现有文件树进入 `.pi/historian`，使用已有预览／下载按钮。首期不自动打开文件、目录、浏览器，不自动开始浏览器下载，不硬编码 Web 私有下载 URL。TUI 沿用现有状态条目显示路径。

### 8.2 空摘要

没有摘要也正常生成两份文件：Markdown 仅保留会话标题，不写“暂无摘要”等提示语；JSON 的 `compartments` 为空数组，运行记录仍按实际导出。没有记录不伪装成导出失败，不触发补摘要。

存在空正文的存储行也不静默丢掉：JSON 保留记录，Markdown 仅输出非空标题，不追加空状态注释。标题和正文全空的边界标记在 JSON 保留，Markdown 不补造空标题或正文。计数以实际导出的行数为准。

### 8.3 失败与部分产物

- 查询／序列化失败：报告真实根因，不返回假的空历史。
- 权限、路径、空间或写入失败：报告操作与目标路径，不改用其他默认目录，不发起重试任务。
- 只有两份文件都写完才报告成功；写入中途失败时明确可能留下本次部分目录，不承诺跨文件事务回滚。
- 不自动清理旧目录或本次部分产物。用户可重试生成新的时间目录，不覆盖已有数据。

不新增锁服务、后台 Worker、定时清理、恢复队列或通用导出框架；不以静默截断应付大历史。若后续实测发现性能问题，再保留证据定向处理。

## 9. Git 与隐私（D7）

导出文件包含真实历史摘要，**不是可直接公开分享的脱敏报告**。摘要与既有错误诊断都可能包含敏感信息。实现／测试阶段只用合成数据；真实导出须另获明确授权，不把产物写进源码提交或治理文档。

命令只写规定的导出产物，**不自动编辑 `.gitignore`、`.git/info/exclude` 或 Git 配置**。使用说明提醒在相应工作目录的 `.gitignore` 中加入：

```gitignore
/.pi/historian/
```

若由更上层统一配置忽略，应由该仓库自行选择匹配 cwd 的规则。不忽略整个 `.pi/`，不假设它本来已忽略，不改动已跟踪文件状态。首期不纳入自动维护忽略规则。

命令不读取认证、Provider 配置、原始模型请求／响应存档；不打包数据库、Session 原文或运行日志。不为导出关闭或重启后台服务。

## 10. 最小实现组织（已授权源码／离线检查）

在 `packages/pi-plugin/src/commands/ctx-export.ts` 增加命令，与现有命令在 `index.ts` 并列注册；数据投影、格式化和路径生成保持可单测。实现体量需要时可拆同目录纯函数模块，不提前建跨 Harness 导出服务或插件平台。

复用：

- Pi 公开命令上下文和 SessionManager；
- MC 当前数据库及既有 DEFERRED 事务能力；
- MC 已有状态发送器及生命周期取消机制；
- Node 已有文件 API；不新增第三方依赖。

不要直接使用带 LIMIT 的运行列表 helper；也不调用衰减渲染、项目 identity resolver、`openDatabase()`、配置 loader、Historian／Embedding／Dreamer。只读命令不应被归入 compaction-off 的写入命令禁用分支。

当前产品改动限于：新命令及测试、`index.ts` 注册、直接所属 README／命令说明与仓库既有发布记录。不顺手修复已有项目身份或宿主内存名称同步问题；导出只读取名称，不修改 Web／Core。

实现入口：[命令](../../packages/pi-plugin/src/commands/ctx-export.ts)、[数据／名称／格式／文件](../../packages/pi-plugin/src/commands/historian-export.ts)、[合成数据测试](../../packages/pi-plugin/src/commands/ctx-export.test.ts)。工厂只在 Pi 分支注册，注册断言保留在既有 `index-env-guard.test.ts`。

## 11. 验收设计

以下是完整验收要求，不因源码审查通过就全部签通过。已执行的定向源码／SDK 纯 API 检查、未执行的运行项及全仓 raw lint 例外见 [2026-10-18 离线验收 Record](../research/2026-10-18-Record-Pi-Historian导出-源码与离线验收.md)。Web／TUI 联合、真实导出与现役运行仍属独立 Gate。

| 验收项 | 合成场景与可观察结果 |
| --- | --- |
| 当前会话归属 | 同一进程、同 cwd 的两个 Session；仅导出调用会话及 `harness='pi'` 的数据，无跨会话／harness 混入。 |
| 正确库 | 传入当前 MC 数据库；在隔离 HOME 下另放一个有相似记录的默认路径库，不访问或扫描它。 |
| 完整读取 | 超过现有列表 helper 5000 条上限的调用记录仍全部导出；顺序、数量和 JSON 数组一致。 |
| 摘要详略 | P1 与 P2–P4 内容不同，另有平铺记录及全空边界标记；Markdown 采用完整正文，不补造空标题，JSON 保留全部存储行和各档位。 |
| 阅读版式 | Markdown 的生成结构只有会话标题、摘要标题与正文，无额外元信息／提示注释；原摘要自带的日期、说明或代码块仍保留，不做关键词清洗。 |
| 记录关系 | 无调用 ID 的失败尝试、未关联 Editor、recomp、存量 upgrade 均按契约保留，不用 INNER JOIN 丢行。 |
| 快照一致性 | 两个临时连接模拟提交发生在三个查询之间；三个集合仍属于同一读事务，事务外才写文件。 |
| 业务数据不变 | MC 相关表、pending、M0 mutation、恢复／flush 信号无变化；无迁移、重建、checkpoint 或写入锁请求。 |
| 零模型请求 | 使用会在调用时立即失败的 mock runner／Provider／Embedding；命令不触碰它们。 |
| 名称与路径 | 中文、同名不同 ID、未命名、路径分隔符、特殊字符、真实路径错误；原名保留，输出不逃逸规定目录。 |
| 改名与重复导出 | 独立写入当前精确 Session 文件的新名后，旧运行实例立即按新名导出；覆盖清空名称、未落盘／内存会话和其他读取错误，名称读取不修改源文件；整体命令允许 §8.1 的非模型回执追加。重复导出不动旧产物。 |
| 诊断保真 | failureReason、error、task 与分类计数的所有键原值保留，不用存在标志代替根因，不额外读取日志或响应档案。 |
| 空结果 | 无摘要但有失败遥测、全部为空及空正文行，按 D5 输出，不自动补摘要。 |
| 错误可诊断 | 注入查询、分类计数解析和第二个文件写入错误；不吞错、不假成功、不清理旧产物。 |
| 生命周期 | 命令采样后只持有普通数据；复用现有生命周期状态发送，reload／会话替换不把回执发给错误运行时，不自建恢复机制。 |
| 模型不可见反馈 | 仅非模型状态条目及路径／计数，无 `sendMessage`／user message，无摘要正文进入通知、details 或日志。 |
| Web／TUI | 隔离宿主验证命令注册与反馈；Web 文件树可看到 `.pi/historian` 并下载两份文件。通知刷新重放、点击链接、自动下载不列为通过要求。 |
| 配置无关 | 未配置模型、memory 关闭或 compaction-off 时，已装载 MC 与数据库条件下仍可导出现存数据。 |

自动验证使用临时目录、合成 SQLite／Session 元数据和 mock；按仓库固定 Bun／目标 SDK 执行相关类型、lint 与测试。选择已审核且不会自动安装依赖的测试入口；当前包级 `test` 脚本含 `bun install`，不能把直接执行它冒充纯离线检查。隔离 Web／TUI 验收和现役安装分别报告；不能以静态源码判断或命令注册代替真实使用通过。性能记录实际耗时与资源，不先发明数值上限或自动截断策略。

## 12. 本轮审查采用的默认方案

| 编号 | 采用方案 | 依据 |
| --- | --- | --- |
| D1 | 当前精确 Session 文件的最新名称元数据；未落盘用内存名；未命名与必要文件名转换，不从正文造名 | 修正内存缓存违背 C5 的路径 |
| D2 | Markdown 完整 P1／平铺 content、纯标题正文；JSON 保留全部摘要档位与三个数据集合 | C6／C9 与审查通过的最小默认 |
| D3 | 本地毫秒时间目录；独占创建；不截短、不重试、不覆盖 | 审查通过 |
| D4 | 既有非模型状态通知显示路径／条数；从文件树取文件 | 审查通过；不承诺通知下载链接 |
| D5 | 空摘要照常生成两份文件；失败不假成功、不自动清理部分产物 | 审查通过 |
| D6 | JSON 保留 failureReason、error、task 原值，不做诊断存在标志或额外采集；无 CSV | 撤回无依据的省略限制，保留排障根因 |
| D7 | 不自动修改 Git 忽略配置，使用者按项目规则忽略 `.pi/historian/` | 审查通过 |

[Advisor 原始审查](../research/2026-10-17-Record-Pi-Historian导出-设计审查.md) 已保存。用户的条件授权随“通过，按 D1／D6 收敛后实施”满足，主 Agent 已采用以上默认完成源码及定向离线验证，结果见 §11；不扩为构建、安装、reload 或真实运行授权。

## 13. 可复核来源

以下 MC 路径相对本文所属源码仓；行号对应 §1.1 基线。示例与验收数据均为设计说明，不来自真实 Session 正文或 Provider 响应。

| 来源 | 证据 |
| --- | --- |
| [Pi package metadata](../../packages/pi-plugin/package.json)、[Fork 边界](../../FORK.md) | 精确 Package／SDK 声明、公开 API／运行态边界 |
| [现有命令入口](../../packages/pi-plugin/src/commands/ctx-status.ts) `:89–126` | 公开命令上下文与当前 Session 身份取得方式 |
| [摘要存储](../../packages/plugin/src/features/magic-context/compartment-storage.ts) `:223–265` | 已保存摘要字段与按 sequence 查询 |
| [摘要解析](../../packages/plugin/src/hooks/magic-context/compartment-parser.ts) `:188–210`、[档位渲染](../../packages/plugin/src/hooks/magic-context/decay-render.ts) `:1–20,116–141` | P1 最完整、content 镜像 P1、注入存在衰减／省略 |
| [运行尝试存储](../../packages/plugin/src/features/magic-context/storage-historian-runs.ts) `:1–116` | 尝试状态、范围、产出、可空调用外键与 best-effort |
| [调用存储](../../packages/plugin/src/features/magic-context/storage-subagent-invocations.ts) `:4–46,155–181` | 角色与计数；列表默认 500／上限 5000，不可直接充当全量导出 |
| [Historian 调用](../../packages/plugin/src/hooks/magic-context/compartment-runner-historian.ts) `:536–568`、[调用计量](../../packages/plugin/src/features/magic-context/subagent-token-capture.ts) `:139–175` | producer／Editor 角色、parent 关系及自由文本错误入库 |
| [SQLite 包装](../../packages/plugin/src/shared/sqlite.ts) `:215–280` | 可写默认 IMMEDIATE、显式 DEFERRED 与同步事务接口 |
| [状态反馈](../../packages/pi-plugin/src/commands/pi-command-utils.ts) `:184–249` | 非模型 appendEntry、RPC 通知／面板及生命周期机制 |
| [既有机制说明](../pi-runtime-mechanism.md) `:269–279` | 衰减和 recomp 范围说明 |

跨仓来源用绝对路径定位，不建立相对链接：

- Pi C1 SDK 根：`C:/Users/admin/.pi/agent/local-packages/pi-web-0.9.3-uika.10-pi1-3b3910b-20261011/install/node_modules/@earendil-works/pi-coding-agent`。`docs/extensions.md:74–87,194–238`；`dist/core/session-manager.d.ts:178,246,277`；`dist/core/session-manager.js:913–935`；`dist/core/agent-session.js:1748–1798`、`dist/core/messages.js:89–96`。分别支撑命令／非模型状态公开契约、名称存取和 sendMessage 的上下文行为。
- Pi-Web 源码根：`D:/Pi/Extensions/pi-web`。`components/ChatWindow.tsx:1490–1494,2003–2017`、`lib/session-reader.ts:1026–1036` 支撑通知／面板与状态条目不自动重放；`app/api/files/[...path]/route.ts:31–38,634–640`、`components/FileExplorer.tsx:398–432` 支撑 `.pi` 浏览与已有下载入口；`app/api/sessions/[id]/route.ts:188–192`、`lib/rpc-manager.ts:1009–1014` 支撑两条重命名路径的区别。名称即时性的运行证据使用合成 Session 文件验证，不接触真实会话。SDK 公开纯解析器由 `dist/index.d.ts:21` 导出，实现在 `dist/core/session-manager.js:91–107`；MC 既有使用先例为 `packages/pi-plugin/src/dreamer/pi-session-api.ts:354–371`。
- MC 现役静态制品根：`C:/Users/admin/.pi/profiles/magic/packages/mc-0.44.3-uika.4-pi1-20261007/install/node_modules/@uika0114/pi-magic-context`。`dist/index.js:17690–17730` 对应状态发送器。Web／C1／MC 反馈链已做静态制品核对，未启动应用、发 HTTP／模型请求或读取真实业务正文。
