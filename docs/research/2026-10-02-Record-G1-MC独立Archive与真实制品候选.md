# G1 MC：独立 Archive 与真实制品候选

2026-10-02。记录本轮 SOURCE → 实际 Artifact 的证据；最终制品 reviewer 尚待回传，不标 M1 或整体 G1 通过。原 develop 实现、现役配置／安装／进程／Session／数据库未改；未启动 Pi、Web 或真实 Provider。

证据根 Run：`C:\Users\admin\.pi\agent-lab\runs\pi-ecosystem-g1-20260930-160107`。下文 Run 相对路径仅定位隔离证据，不把日志、制品或安装树纳入源码仓。

## 候选来源和真实包

- 隔离 worktree 干净提交：`97d7a9e46619281689fe4e2c61c1a6790e12c06c`。仅固定本任务 75 个文件；显式暂存、逐文件规范化检查，无任务外内容。未合并原 develop、未新建长期分支、未推送或发布。来源及暂存证据：`logs/mc-reviewed-staging-1.json`、同名 proof 与提交命令回执；不把工作树构建结果当 Archive 结果。
- 实际 Package：`@uika0114/pi-magic-context@0.44.3-uika.1`，大小 **1,839,840 bytes**、**24 个文件**，只包含 README、manifest 和 22 个 dist JS 入口／chunks／transformers。无状态、日志、数据库、Session、缓存、模型权重或本机资料。
- SHA-256：`47714756571bf749fd9ba224f1a4b58ef5a6c5105a8e5783ed669d10db6a969b`。
- SRI：`sha512-dk8RHyO5wTxwTRjJAwtZKtAiIxyXr382Zna2LraRS5crswWfA5XTMDmvJGq0XI9AIHe/jR4R/CCxdpULL7uQzQ==`。
- 固定 manifest：`artifacts/mc/manifest.json`；真实 tar 在同目录，解包核验在 `fixtures/mc-real-tar-1`。包入口／精确 optional host peers／选择性清理与 TypeBox bundle 契约见上述提交的 `packages/pi-plugin/package.json`、`scripts/clean-dist.mjs`、`README.md`、仓根 `PATCH.md`。未添加临时绝对 SDK 来源到产品 manifest。

## Archive／C1 源码复验

1. 首次默认 Git export 受 autocrlf 影响，raw-byte 验证失败，尚未进入 SDK 转移；目录、原 tar 与退出状态保留。新目录仅以本次命令的 `git -c core.autocrlf=false archive` 导出，不改仓库或全局设置。
2. `capsules/mc-archive-97d7a9e4-literal` 的 **2722** 份输入与提交的 Git blob 原字节一致；冻结 Bun 锁 SHA `67f8ef6b05523d99ff4f9cb1fb5b9833ad48ab04159a41bf0f017b7145f088b9`。Bun **1.4.2** 冷安装，禁用 scripts。
3. 仅在受控开发图换入固定 C1 八包，非 SDK **93576** 项文件／目录／链接在转移前后全量相同；整体后扫两次超时保留，之后只读分片核验、合并完整路径集合通过，不重复覆盖 SDK。不是正常私有依赖安装或生产审计。
4. 类型检查覆盖四 workspace，退出 0；完整 Pi 包 **1487 pass / 0 fail / 3 既有辅助 skip**，1490 tests／132 files／82221 assertions；共享受影响九文件组合 **112 pass / 0 fail / 428 assertions**。不是完整共享集，重复组不相加。
5. 测试后八包 **2973** 个文件再次与经 SHA／SRI 校验后新解包的真实 C1 tar 完整文件集合及字节相同；八个当前 SDK 单副本，旧版兼容开发实体明确保留，未混入 `.99.2`。非 SDK 比较仅覆盖 SDK 转移前后，不声称测试后全部重扫。
6. Archive 构建、`npm pack --ignore-scripts` dry-run／实际 pack 均退出 0；以新的候选输出交付，不覆盖 C1／Web／Cron 或现役制品。

源码绑定和最终 SDK verifier：`helpers/mc-archive-c1-bytes.cjs`，最终 `logs/mc-archive-c1-verify-proof.json`；非 SDK 分片证据和前置清单留 Run。完整命令、参数、真实退出与超时状态在上述 proof 引用的 `logs/*.json` 和原日志，不靠摘要数字替代。

## 行尾静态方法

- 原始 CRLF 源码直接 lint 仍红，官方同对象基线也报 **198／1079** 个格式错误；原回执不回写为绿。
- canonical-LF 方法局部复审 `PASS-MC-LF-LINT-LOCAL`，reviewer `sa_03026d87-cb02-4d84-a8ac-b582cf7611c7`；未改源文件或 lint 规则，不声称跨环境保证。原方法与限制见 `2026-10-01-Record-G1-MC源码Lint行尾基线对照.md`，回传冻结在 `reviews/mc-lf-lint-local.json`。
- 独立 Archive 的完整 LF 副本 Pi **210** 文件与共享 **1082** 文件检查退出 0，warnings／info 保留；逐文件证明只有 CRLF→LF。该轮 Node proof／实际完整 lint 程序参数与退出见 `logs/mc-archive-lf-method-proof.json`，复用前述已审 LF 方法；没有名为 mc-archive-lf-method.cjs 的独立 helper。这不是原始 Artifact 字节的直接 lint 通过。

## 正常 npm 双安装树／审计

- 两个新 prefix：`fixtures/mc-normal-pair`、`fixtures/mc-normal-pair-relocated`。均正常 npm 安装实际 MC tar 与固定八个 C1 tar；root overrides 绑定同名直接依赖。无 Bun SDK overlay、源码链接或现役路径，安装脚本禁用。
- 每树完整枚举 **1618** 个目录；MC **24**、SDK **2973** 文件的完整集合／字节／版本及公共入口核验通过，每种 SDK 仅一物理副本及一 lock 条目，无旧 SDK 混入。两份真实 npm 锁相同，SHA `5c932bc2923a1bb078977bc939cebe8b545f8f08df253b842f704683138cf990`。
- `helpers/verify-mc-normal-pair.mjs`、`logs/mc-normal-pair-identity-1-proof.json`。实际安装命令 `mc-normal-install-1`／`mc-normal-install-relocated-1` 均退出 0。
- 首轮两份 audit 因 registry 端点失败退出，不算零漏洞；一次有界重试 `mc-normal-audit-2`／`mc-normal-audit-relocated-2` 均退出 0、未超时，production metadata 的漏洞各级及 total 均 **0**。未执行 audit fix。完整 JSON 输出／日志仍在 Run。
- 两处 packed ESM entry 的真实 Node import 均成功，default 为 factory function；**没有调用 factory、注册工具或启动 Runtime**。`logs/mc-normal-packed-import-1.*`。不能用它证明 Package discovery／真实装载。

## Bundled 源包补充检查

正常 npm audit 不自动覆盖编译进 dist 的开发依赖。为避免遗漏，另在隔离输出执行三个已审构建入口的 metadata probe，main、web、Node-WASM 输出均与实际包逐字节相同；Node-WASM 执行原构建脚本，仅临时变更输出目录并启用 Bun 官方 metafile，不改产品源码。

- 三种 metadata：`logs/mc-bundle-{main,web,wasm}-metafile.json`。
- 原 Node-WASM 脚本：提交的 `packages/plugin/scripts/build-transformers-node-wasm.ts`；限定 probe：`helpers/probe-mc-wasm-metadata.mjs`。
- 12 个精确源包版本及 metadata SHA：`logs/mc-bundled-source-packages-3.json`；名单含两条只在 Node-WASM 明确展开的 Hugging Face 依赖，未仅检查 main。
- 匿名 npm registry bulk advisory 请求：`helpers/audit-mc-bundled.mjs`；`logs/mc-bundled-advisory-all-proof.json`／`mc-bundled-advisory-all-response.json`，HTTP 200、**0 advisory**。属于公开依赖安全元数据请求，不是 Provider 请求。
- **范围限制**：这是三个实际输出的精确输入包版本 advisory 检查，不是展开上游 prebundle 内部全部模块的完整 SBOM；不能把“当前未报 advisory”解释成无风险保证。前两次输入枚举／参数机制的失败或不完整证据保留，不计为本次结论。

## 准入边界

最终 reviewer `sa_8ef9a769-3af5-4773-afc8-da50058a7159` 正在审查，输入为 `reviews/mc-artifact-admission-evidence.json` 及指定 verifier／真实审计日志；此记录不预支 PASS。

安装脚本／native 实际能力、正常 Pi discovery 与旧数据恢复、联合长期运行、真实 Provider、OMP／Hermes、现役启用属于后续独立 Gate。本轮没有下载 embedding 模型或运行真实 Historian。MC／整体 G1 尚未宣告通过，E5 静态类型阻断和其他 Owner 继续按总计划处理。