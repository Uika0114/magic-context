# M1：MC 0.44.3 / Pi 1.0.0 候选

2026-10-03。**M1 已闭合 G1 制品准入：`0.44.3-uika.2` / `e105fd6d`，ACCEPTED-M1-G1-ARTIFACT。** 独立reviewer按用户裁决跳过、不记PASS；源码/构建、正常双位置装配、来源与安全检查通过。总协调及裁决：`C:\Users\admin\.pi\agent\docs\tasks\Pi生态升级-1.0.0执行计划.md`、`C:\Users\admin\.pi\agent\docs\decisions\Pi生态升级与Hermes-Magic-Context接入方案.md`。只交付Pi Package和共享核心身份，不接入Hermes、真实库/Historian或现役；整体G1与G2尚未通过。

## 输入与复用

- 上游维持 `0.44.3` / `8aa0c7bf0c6c831f9e9719e1e224a2bd0034a72f`；从 [旧 M1](G1-Pi-0.99.1候选.md) 闭合提交 `97d7a9e46619281689fe4e2c61c1a6790e12c06c` 开始新 detached 候选。
- 新 Pi Package 槽位 `@uika0114/pi-magic-context@0.44.3-uika.2`，实施前查重；旧 `.1` 和全部红/绿回执保持冻结，不覆盖旧 Run。
- 目标正式 Pi `1.0.0` / `a13d35a742c6ef8462812a28fbe1d8c8b7431c32`，最终消费 C1 私有精确 tarball闭包；不以公开开发锁或旧overlay代替。
- 原 develop 已有文档/代码不混入。复用已迁移必要行为和夹具，主要改 SDK/锁/实际接口差异；不新增 schema 或擅自收窄 R1 恢复范围。

## 实施范围

1. 完整读适用父 AGENTS、README、候选 workspace/pi-plugin manifests、Bun锁、构建/preload、PATCH及目标公开SDK；本仓无独立AGENTS时明确继承父区，不编造子规则。
2. 复核全部 active SDK pins与 version-scoped overrides 对1.0.0的来源/闭包。保留旧兼容aliases，不能用全局override误替换它们；原来八条只是旧清单，按目标实际依赖核完整范围。
3. 维持 Bun `1.4.2` 与已确认锁格式，必要更新后 `bun install --frozen-lockfile --ignore-scripts` 冷重现，核scope/真实解析和锁幂等；不在产品manifest写本机绝对路径。
4. 保留嵌入宿主CLI定位、terminal error优先、manual two-pass每chunk、下一消息物化、marker/无marker恢复、持久冷却与门禁不消耗意图、有界分词/脱敏、usage以及maintenance ledger的原行为。
5. 只适配Pi1.0.0实际public hooks、Model/Session/SDK调用，核reload/MCP与factory清理；不导入Web/Subagents内部，不改变provider/账号、产品120秒等待或新增调度器。
6. 共享核心仍单一源码/构建来源，保留Pi/Hermes将来交接指纹，不宣称Hermes/OMP当前通过。Windowspath containment等既有限制未证实前不关闭，也不启用Dreamer/Sidekick。

## 验证顺序（G1 范围已授权）

- 分离公开目标开发图、固定C1受控验证胶囊、真实npm安装图。测试后重新核C1全部SDK文件与新解包tar；胶囊不是正常私有Bun安装，不能回写假的锁或安装结论。
- 每个进程隔离HOME/AgentDir/SessionDir/XDG/TMP，并清除或重定向显式 `MAGIC_CONTEXT_STORAGE_DIR`；临时SQLite、合成数据、Provider/额度/embedding全部mock，禁止模型下载和现役subc数据。
- 用目标既有bunfig/preload执行完整Pi包非E2E测试；从 `packages/pi-plugin` 运行 `bun test` 的直接等价入口，不重复调用未审/未保护的install wrapper。记录实际文件清单/命令/退出，不沿用旧1487pass。
- 重跑 subagent-runner、ctx-wrapup及signals、startup-rehydration、in-process latch、pi-historian-runner、context-handler、todo和maintenance组；保留红反例和所有健康controls，重复组合计数不相加。
- 共享组覆盖 storage-ops、estimate-tokens、redaction、subagent-token-capture、pending ops / maintenance受影响组；完整共享组是否运行依目标差异/preload明确，不冒充所有workspace全测。
- `bun run typecheck` 覆盖既有四workspace；Pi/plugin的完整lint读取各包脚本执行。历史CRLF导致raw红仍诚实报告：如复用canonical-LF对照，必须本轮逐文件证明只换行尾、全量规则/文本等价，不以旧对照或局部lint替代。
- 假时钟与mock至少覆盖同步throw/取消/lease/初始wrapup/无历史、显式bypass/成功清除、失败冷却与重建、分支/跨harness、provider诊断、tokenizer surrogate/长文本、脱敏正反、accepted工作计数至终态。

## 制品与交接

1. 同步候选README/PATCH/Unreleased和执行结果；按既有G1授权完成正常差异/锁检查与hooks后本地任务提交，不等待独立reviewer，不混入原develop文档。
2. 干净提交独立archive/cold install后重跑适用检查；执行已审 `bun run --cwd packages/pi-plugin build` 及其需要的既有共享/retina构建，不执行整个root发布、dashboard/Rust/Docker/E2E。
3. 在 Pi Package 根 `npm pack --ignore-scripts --pack-destination <本次artifacts/mc>`；核index/subagent-entry/calibration/chunks/exports、选择性清理、外部native、许可证和排除项，无状态/凭据。
4. 记录共享核心/SDK/source/lock/tarball指纹。包内生产依赖、实际正常npm两位置装配及可识别bundle源包风险分别审查；不能把Bun胶囊audit写成真实分发树安全，也不夸大prebundle内部SBOM覆盖。
5. 正常安装树核同源SDK物理布局与公共入口、Pi包字节、native可导入和安装脚本边界；G1 packed import不得偷偷启动factory/Runtime。实际Pi discovery、Historian child/数据库及四入口在G2验证。

通过：本轮目标类型/完整适用回归/源码行尾证据/构建/依赖安全/真实制品与正常装配无阻断；独立review按用户裁决跳过，不作前置、不冒称PASS。旧PASS只作输入，缺类型/安装/SDK证据时不以局部数量收口。

数据迁移只在G2合成库或另行获准副本；G3首次接触现役库前核schema/一致备份/全部reader和回滚兼容。任何回退都不覆盖新记忆、Session或SQLite。

## 当前实施证据

- 新 Run `C:\Users\admin\.pi\agent-lab\runs\pi-ecosystem-1.0.0-20261002-135004`；`worktrees/mc-source` 是从97d7a9e4创建的独立detached候选，不混原develop工作。
- `0.44.3-uika.2` 槽位查重后，八包开发SDK和两个optional peer固定1.0.0，version-scoped overrides及两份契约测试相应对齐；产品实现未修改。
- Bun1.4.2正常生成锁：1548→1547条，1539条不变，仅八个SDK升级，移除agent-core下已不用的diff8.0.4副本；20条旧SDK记录及四aliases不变，无新非SDK身份。
- 从无node_modules开始的两次冻结安装均因四个大包持续下载/解包达到180s上限，失败现场保留。将旧Run成功安装的四个相同锁版本/SRI registry缓存的55文件复制到新Run并逐文件比对后，由Bun正常完成frozen/ignore-scripts安装；不复制旧node_modules、不转签旧测试，锁哈希不变。
- 八个真实Node公共解析入口及公开SDK2545文件与G0真实tar/SRI一致；16项metadata/lock/TypeBox测试、四workspace类型检查通过。完整Pi实际重跑1487 pass / 0 fail / 3既有辅助skip（132文件/1490测试/82221断言），不是复制旧数字。
- 固定C1新胶囊先正常Bun冻结安装，再仅换八包真实tar字节（先unlink旧hardlink，不覆盖缓存）；完整Pi1487/0/3、共享112/0、四workspace类型通过。测试后新解包tar/2545 SDK文件/8公开入口/目标单副本复核通过；2722源码、93576项非SDK文件/目录/链接未变。不是正常私有安装或生产审计证明。
- 原文件完整lint：共享1082文件退出0；Pi首次仅一处本轮metadata测试排版错误，定向修复后210文件退出0，16契约测试再通过，TypeScript输出与已测版本相同。保留11 warning/1 info及共享1 warning，不改规则或断言。
- 更正旧行尾归因：直接git cat-file核2465个上游8aa0c7bf文本blob均无CRLF，逐字节匹配literal archive；旧“Git blob本身CRLF”说法错误。旧红回执/Record不改，本轮不套旧错误数或创建LF副本来代替原文件lint。
- 本地干净提交 `e105fd6dfbf164ab3cbd8ff1d06b17d92cd6bce4` 固定九个任务文件；独立archive2722文件与Git blob一致。重新冷装/固定C1后完整Pi1487/0/3、共享112/0/0、四workspace类型、两份完整原文件lint和构建通过。
- 真实tar24文件，SHA256 `632aec94cce3535b5e053eaba01d22941daf691f306303ca75cdc239d42a5d3e`；正常双位置冻结npm装配每树MC24/SDK2545文件、九包单副本、16公共解析及完整来源通过，native可导入，未调用factory。生产锁/两安装图audit各0；三bundle输出与真实tar一致，12精确源包advisory为0，非完整prebundle SBOM。
- `artifacts/mc/admission.json`、`artifacts/mc-kit/manifest.json` 固定身份、43份命令/日志指纹和边界。原安装超时、lint排版、bundle清单误读及统计误取子runner的失败均保留，不回写为绿。
- 冻结回执：[MC Pi1候选制品交付](../research/2026-10-03-Record-G1-MC-Pi1候选制品交付.md)。原develop和旧制品不动；后续真实Pi/Web联合装载、持久库/Schema迁移、后台任务及模型请求分别等待G2/G3授权。