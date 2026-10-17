# Record：Pi Historian 导出——源码与离线验收

创建日期：2026-10-18（本机 UTC+08:00；本轮执行对应 UTC 2026-10-17）。
适用范围：私有 Pi 1.0.0/C1 目标下的 MC 源码功能验收，不是制品、现役装载或真实 Session 导出验收。

## 结论

- Advisor 设计审查通过，D1 精确当前文件名称读取与 D6 保留已存诊断已纳入实现。
- `/ctx-export` 源码已完成，本功能定向离线验收通过：69 项不同的合成/回归测试，Pi 源码 `tsc --noEmit`，本次 5 个 TS 文件原仓 lint，以及 Node 24 原生 SQLite 与固定 C1 公开解析器验证。
- **原仓全量 raw lint 未通过**：最初 203 个 CRLF 格式错误；主 Agent 只将本次已修改的 `index-env-guard.test.ts` 按既定格式转为 LF 后，剩余 202 个既存文件格式错误。没有关闭检查、修改行尾配置或格式化其他源码。
- canonical 副本与 HEAD 的 lint 均为 0 errors、相同 14 warnings + 1 info；副本 PASS 不等于本机 raw 全仓 PASS。
- 未构建、打包、安装、reload、启动应用或执行真实会话导出；未暂存、提交、推送。部署 `.4` 制品尚不包含本功能。

## 来源与授权

- 源码起点：`develop` / `0894f29937983de9b5fd8d37c862a3282f4b0aa8`；审查开始前仅设计初稿未跟踪，产品源码无未知改动。
- 用户明确条件授权：advisor 审查通过后可开始实现；不将此扩展成构建、安装或真实任务授权。
- [正式设计](../specs/pi-historian-export.md)。
- [Advisor 完整审查](2026-10-17-Record-Pi-Historian导出-设计审查.md)。
- [源码用法说明](../../packages/pi-plugin/README.md)。

## 实际实现

- Pi 工厂新增一个 Pi-only 注册；未修改 OMP/Core/Web 或共享压缩实现，未增配置、依赖、迁移或平台桥接。
- 调用时同步捕获 Session ID、cwd、内存名和精确文件路径；已有文件以只读流提取最新 `session_info` 名称，空名按原生语义清除；只有纯内存/ENOENT 使用内存名。无目录扫描、`SessionManager.open()` 或 Session 文件补行。
- 在既有 MC 连接的一次同步 `DEFERRED` 事务内，按当前 ID/harness 取得三组物化数据；不调用有分页上限的列表、不做模型预算过滤、不推导未保存内容。保留独立调用、空 FK、存量 upgrade、JSON 所有分类键和已存诊断。
- 事务外按当前 cwd 创建新时间戳目录并依次写 JSON、Markdown；最终目录独占创建，不覆盖旧导出；第二文件失败保留 partial 并报错，不冒充成功。
- Markdown 仅生成会话/摘要标题与完整 P1 或 legacy content；不增加序号、范围、日期、注释或空结果提示，不处理正文已有格式。生成标题单行化与 Markdown 转义仅用于保留可见标题含义。
- 回执复用既有 `ctx-status` 非模型 entry/通知，仅含路径、文件与计数；正常回执追加是允许的既有副作用。“源文件不变”的断言针对名称读取，不是承诺整个命令不追加非模型回执。

## 离线验证结果

全部标签证据根：`C:/Users/admin/AppData/Local/Temp/mc-historian-export-1792252979785`。每项保存 command/result 与 stdout/stderr，不将缓存或日志纳入 Git。

| 标签 | 实际命令/范围 | 结果 |
|---|---|---|
| `unit-04` | `bun test --timeout 30000 src/commands/ctx-export.test.ts` | 20 pass / 0 fail；108 expect；含 Node 24 原生 SQLite、元数据读取与已填充默认库干扰场景；30s 预算来自既有串行测试脚本 |
| `commands-01` | `bun test src/commands/ctx-commands.test.ts src/commands/pi-command-utils.test.ts` | 32 pass / 0 fail |
| `lifecycle-01` | `bun test src/index-in-process-latch.test.ts` | 15 pass / 0 fail |
| `guard-03` | `bun test src/index-env-guard.test.ts` | 2 pass / 0 fail；包含新命令工厂注册与 child 全禁注册断言 |
| `types-02` | 包目录内 TypeScript 5.9.3 `tsc --noEmit --pretty false` | exit 0；没有运行会发射 Retina 产物的 package typecheck wrapper |
| `lint-owned-04` | 包目录内 `biome check` 本次 5 个 TS 文件 | exit 0；原仓直接检查，无规则覆盖 |
| `c1-api-01` | Node 24.16.0 + 实际 C1 公开 SDK `1.0.0+uika.1` + 合成 JSONL | 最新落盘名、清空名、内存/ENOENT、只读源内容、I/O 根因均通过；fetchCalls=0 |
| `lint-summary-02` | 包目录内 `biome check src --reporter=summary --max-diagnostics=none` | **exit 1**；217 文件，202 errors / 14 warnings / 1 info，错误均不在本次 5 个 TS 文件中 |

收尾 `audit-02`：10 个本任务文件、21 个本地链接，无失效链接、凭据特征命中、裸控制字符、变更越界或行尾空白；tracked `git diff --check` 与新增文件空基线 check 均无错误，暂存区空、HEAD 未变。治理仓现有其他改动未处理；本轮产品和记录变更只在 MC 源码仓。

工具链：固定 Bun 1.4.2（不是全局 1.3.14）、Node v24.16.0、Biome 2.5.1、TypeScript 5.9.3。源工作区普通 SDK peer 实际为 `1.0.0`；另外用只在临时验收进程生效的 resolve hook 将新名称读取函数的公开 SDK import 指向固定 C1，不能把普通 peer 验证冒充 C1。该探针不修改产品或安装，也不是完整 Extension 装载验收。

固定 C1 SDK 代码根：`C:/Users/admin/.pi/agent/local-packages/pi-web-0.9.3-uika.10-pi1-3b3910b-20261011/install/node_modules/@earendil-works/pi-coding-agent`。固定 Bun：`C:/Users/admin/.pi/agent-lab/runs/pi-ecosystem-1.0.0-20261002-135004/tools/bun-1.4.2/bun.exe`。

关键覆盖：另有已填充、同 ID 的隔离默认路径库时仍只使用调用库；无摘要但有失败遥测正常导出；超过 5000 条不截断；跨会话/跨 harness 隔离；三查询间另一个 WAL 连接提交而快照不混时点；坏分类 JSON 不伪造空历史；完整 P1/legacy/全空标记；保留正文原有注释/代码；零摘要仅标题；中文/必要 Windows 文件名转换；目录重名不覆盖；第二文件失败不假成功；相同 cwd 并行会话不串数据；关闭后不取 live cwd、不发迟到回执。

## 数据安全与验收边界

- 只使用合成 JSONL、临时数据库和 fake 上下文/进程 fixture；未读取真实 Session 正文、真实 MC 业务库或认证资料。SDK 路径只用于代码/manifest 与公开函数验证。
- 对测试目标准备独立 HOME、USERPROFILE、XDG、AgentDir、SessionDir 和 TEMP，清理凭据/运行上下文环境变量并前置固定 Bun；未改全局环境或现役配置。Node compile cache/coverage 环境均未启用。
- 命令测试用模型/上下文访问 tripwire；Node/C1 探针阻断 fetch。未调用真实 Provider，未拿真实用户历史做 canary，未产生目标功能模型请求。
- 测试夹具初始化/迁移临时库是前置设置，不是导出命令迁移数据库。WAL 并发测试中的写入由独立测试写者制造，不是导出查询的副作用。
- 完整包 test/typecheck wrapper 会触发依赖安装/构建，本轮未运行；没有把定向 69 项测试说成全仓测试通过。
- Pi-Web 真实命令交互/下载、TUI 联合、候选制品和现役装载、真实导出均尚未执行。

## 源码指纹

以下为最终本次 TS 文件的原始字节 SHA-256（全部 LF）；后续改动需重新验收：

| 文件 | SHA-256 |
|---|---|
| `packages/pi-plugin/src/index.ts` | `1de4093d020ef6a393bc7fd06b865ad9b1211d89dff7a2fc08d39937a6ba98cb` |
| `packages/pi-plugin/src/index-env-guard.test.ts` | `61fe536af6d94cb6be5ba324880e775d36689f40fc5fde1c0ad872b9935dd335` |
| `packages/pi-plugin/src/commands/ctx-export.ts` | `22364595ab7bc81aea01be7bb434671102e214e95f8860b9dd7ba5f3636701af` |
| `packages/pi-plugin/src/commands/historian-export.ts` | `8d7b26ef35a76483d226f5c0baebc0c69f2bc520c5e0e3923babb89f99d2537b` |
| `packages/pi-plugin/src/commands/ctx-export.test.ts` | `f1063043878934ebf6f272b2cb20a4e2d4df6ff06bf8a43206a7778c70b5acfe` |


## 全仓 lint 对照的完整受委派输出

以下是 general-purpose 在主 Agent 对 `index-env-guard.test.ts` 做单文件 LF 格式化**之前**的报告原文；其中 203 指处理前。本轮最终 raw 全量为上表 202，本次 5 文件原仓直接检查已为 0。主 Agent 未把旧错误计数改写进原始报告。

---

Subagent 01a14aae-ffb4-76c8-8e3a-a30aff79ebca completed.

## 结论

**本任务（pi-historian-export）没有新增 lint 错误需要修复；203 个 error 全部是本机 checkout 的 CRLF 行尾产物，与任务内容无关。不能宣称全仓绿——本机 raw 状态下 `bun run lint` 确实 exit 1。**

### 1. 全量 lint 分类（原仓同配置）

`bun run lint`（= `check-bun.mjs && biome check src`，biome 2.5.1 / node v24.16.0 / bun 1.4.2）：exit 1，`Checked 217 files`。

| category | severity | count | files |
|---|---|---|---|
| `format` | error | 203 | 203（每文件恰好 1 条） |
| `lint/style/noNonNullAssertion` | warning | 14 | 3（`maintenance.test.ts`×9、`pending-recovery-factory.test.ts`×3、`inject-compartments-pi-mural.test.ts`×2） |
| `lint/style/useTemplate` | info | 1 | `dreamer/retrospective-heap.test.ts` |

完整路径清单（仅 path/category/severity，无源码）：`lint-baseline-probe/format-error-paths.txt`。

### 2. 行尾/checkout 元信息

- `core.autocrlf=true`，来源 `C:/Program Files/Git/etc/gitconfig`；无 local 覆盖；`core.eol`/`safecrlf` 未设。
- `.gitattributes` 只给 crates fixtures 和 `packages/pi-plugin/src/fixtures/issue-485-pre-fix-served-arrays.json` 钉了 `eol=lf`；`git check-attr -a` 对 `src/index.ts`、`src/index-env-guard.test.ts` 返回**无属性** → 由 autocrlf 决定。
- worktree `src`：217 文件 = **203 CRLF + 14 LF + 0 混合**；HEAD blob：214 文件、**0 个含 CRLF**。
- `src` 下**被忽略文件 0 个**；3 个新文件是 untracked 且未被 ignore。
- **203 条 format error ↔ 203 个 CRLF 文件，1:1，无例外**；14 个 LF 文件零 format 诊断。
- CI（`.github/workflows/ci.yml` 的 `Check (pi-plugin)`）跑在 `ubuntu-latest`，那里 autocrlf 默认 false → 行尾是 LF。

### 3. 隔离对照（同一 biome 二进制、同一 biome.json、同一命令与 reporter，未关规则/未改配置/未隐藏诊断，`diagnosticsNotPrinted=0`）

| 对照树 | 内容 | 结果 |
|---|---|---|
| `tree-raw` | worktree `src` 逐字节复制（混合 CRLF/LF），217 文件 | exit 1，**203/14/1**（与原仓一致） |
| `tree-canonical` | 同一内容，**只做 CRLF→LF**，217 文件 | **exit 0，0 errors**，同样 14 warnings + 1 info |
| `tree-head-canonical` | `git cat-file --batch` 取 HEAD 规范内容（LF），214 文件 | **exit 0，0 errors**，同样 14 warnings + 1 info |
| `tree-head-crlf` | 仅把 **HEAD 版** `index-env-guard.test.ts` 转成 CRLF | 恰好 **1 条 format error** |

→ 203 条 error 纯粹是行尾差异；任务内容在 canonical 形态下与 HEAD 一样零 error，warning/info 集合也完全相同。

### 4. 本任务 5 个 TS 文件

| 文件 | worktree EOL | 原仓诊断 | canonical 诊断 |
|---|---|---|---|
| `src/index.ts` | LF | 无 | 无 |
| `src/index-env-guard.test.ts` | **CRLF** | **1× format error** | 无 |
| `src/commands/ctx-export.ts` | LF | 无 | 无 |
| `src/commands/historian-export.ts` | LF | 无 | 无 |
| `src/commands/ctx-export.test.ts` | LF | 无 | 无 |

5 文件定向跑：raw exit 1（仅那 1 条 format）、canonical exit 0/0 诊断。`index-env-guard.test.ts` 的 error 可用**改动前的 HEAD 内容**在 CRLF 下复现（见上表），`git diff --numstat` 为 `1 0`（仅加 1 行，非整文件重写），故归因为既存 checkout 行尾，不是本任务新增内容问题。5 个文件都没有 `noNonNullAssertion`/`useTemplate` 诊断。

### 5. 限制与不可比点

- 无法从历史证明该文件在改动前就是 CRLF（无历史快照），但"HEAD 内容 + CRLF 即报同一条 error"的对照足以说明错误类别与新增内容无关。
- 对照树是**非 git 目录**（`vcs.useIgnoreFile` 在此无可忽略项，`src` 下实际 0 个被忽略文件），且是**副本 PASS，不等于原仓 PASS**；原仓 raw 仍 exit 1。
- 临时副本含源码字节（对照所需），仅在指定 Temp 根内，未打印、未写产品仓（复核后 `git status` 与开始时完全一致，HEAD 未变）。

### 6. 需要源外治理的部分（我没有做，也不建议我自行做）

要本机绿，得动仓库级行尾策略（把 worktree 归一为 LF，或给 `src/**` 加 eol 规则／对本仓设 `core.autocrlf=false`）——这会改全仓行尾，属源外治理。那 14 warnings + 1 info 在 HEAD 就存在，与本任务无关。

### 证据位置（均在 `C:/Users/admin/AppData/Local/Temp/mc-historian-export-1792252979785/`）

- `lint-baseline-probe/summary.json`（机器可读汇总）、`format-error-paths.txt`
- `lint-baseline-probe/probe-{tree-raw,tree-canonical,tree-head-canonical,head-crlf,canonical-files,bun-lint,mini}-01/`（各含 command.json/stdout.txt/stderr.txt/result.json）
- 新 label 证据 `lintprobe-json-01/`、`lintprobe-files-01/`（在 Temp 根，旧 `lint-01` 等未覆盖）
- 脚本：`lint-baseline-probe/{probe-run,parse-lint-json,cross-ref-eol,list-eol,extract-head,build-summary,dump-paths}.mjs`
- 对照树：`tree-raw/ tree-canonical/ tree-head-canonical/ tree-head-crlf/ tree-mini/`（共约 12MB）

复核命令：`node check.mjs lintprobe-json-01 biome check src --reporter=json --max-diagnostics=none`；`node lint-baseline-probe/probe-run.mjs probe-tree-raw-01 <tree> biome -- check src --reporter=json --max-diagnostics=none`；`node lint-baseline-probe/build-summary.mjs`。原始 `lint-01` 日志我只取 result/summary/tail，未通读；`probe-bun-lint-01/stderr.txt`（145KB，含 Biome 文本 reporter 的源码框）未显示。

**待主 Session 接续**：验收证据由你统一保存；如需给出"本任务 lint 通过"的正式判定，应基于 canonical 对照 + 5 文件定向结果，并显式注明原仓 raw 因本机 autocrlf 仍非绿。
