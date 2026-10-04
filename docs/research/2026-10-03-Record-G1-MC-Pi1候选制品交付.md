# G1 MC：Pi 1.0.0 候选制品交付

2026-10-03。**M1 的 G1 制品准入闭合：`ACCEPTED-M1-G1-ARTIFACT`。** 独立审查按用户本轮裁决跳过，不记为 PASS；本记录冻结本次源码、制品与正常装配证据，不表示整体 G1 或 G2 通过。

证据根 Run：`C:\Users\admin\.pi\agent-lab\runs\pi-ecosystem-1.0.0-20261002-135004`。下述 Run 相对路径定位仓外证据，不把日志、安装树、缓存或制品纳入源码仓。总授权：`C:\Users\admin\.pi\agent\docs\tasks\Pi生态升级-1.0.0执行计划.md`。

## 身份与改动

- Package：`@uika0114/pi-magic-context@0.44.3-uika.2`；干净 detached 提交 `e105fd6dfbf164ab3cbd8ff1d06b17d92cd6bce4`，从已冻结 `97d7a9e46619281689fe4e2c61c1a6790e12c06c` 前移。未合原 develop、未推送或发布。
- 仅九文件：根 `package.json`、`bun.lock`、`README.md`、`PATCH.md`、`CHANGELOG.md`；`packages/pi-plugin/package.json`、`README.md`、`src/private-package-metadata.test.ts`、`src/sdk-lock-contract.test.ts`。产品实现和已迁移的必要行为不改。
- 八个公开开发 SDK 与两个 optional host peers 对齐 `1.0.0`，version-scoped overrides 不覆盖旧兼容 aliases。Bun 生成锁 1548→1547 条；1539 条不变，仅八 SDK 升级、移除不再需要的旧 agent-core/diff 副本；20 条旧 SDK 记录及四 aliases 保留。
- 固定私有 C1 source：`b19ab2d06fd3f9e2013b2ee7d63bd48a7c9c2ac2`；coding-agent `1.0.0+uika.1`，按真实八包来源验证，不把同版本字符串当同源。
- 共享核心 `packages/plugin` Git tree：`9c480ba1cf833fb18823bad10cda6dac3168e3ae`，与前一候选相同；只是后续 Hermes 的可追溯输入，不是 Hermes 接入完成。
- 真实 tar：`artifacts/mc/uika0114-pi-magic-context-0.44.3-uika.2.tgz`；SHA-256 `632aec94cce3535b5e053eaba01d22941daf691f306303ca75cdc239d42a5d3e`，24 文件（README、manifest、22 个 dist JS 入口/chunks）。`artifacts/mc/manifest.json` 保存完整清单及 SRI。无模型权重、数据库、Session、缓存或运行日志。

## 源码、archive 与构建

1. 工具链为 Windows x64、Node 24.16.0、隔离 npm 11.13.0、Bun 1.4.2；每个检查隔离 HOME/AgentDir/SessionDir/XDG/TMP/显式 MC 存储并排除真实凭据。安装禁用 lifecycle scripts。
2. 公开开发图的八包/2545 文件与 G0 真实 tar/SRI 一致；16 项 metadata/锁/TypeBox 契约、四 workspace 类型、完整 Pi **1487 pass / 0 fail / 3 既有辅助 skip** 通过。
3. 固定 C1 开发胶囊从正常 Bun 冻结安装开始，仅换入八包真实字节；测试后重新核 2545 文件/八公开入口/当前 SDK 身份，2722 源码及 93576 项非 SDK 文件/目录/链接未变。该胶囊不是正常私有 Bun 安装或生产审计。
4. 干净提交以命令级 `core.autocrlf=false` 导出独立 `capsules/mc-archive-e105fd6d`；2722 文件逐一匹配 Git blob。源码 tar SHA-256 `dea0f5b4a2d1eb731574fe64cec9b42fe30ada3b0a2a8dd396a2ea137c2654b3`；Bun 锁 SHA-256 `98a7ed195a67b10c0b538a64a6618cf7ec79958940e08ecf5360db5c8926366e`。
5. archive 冷装及固定 C1 后重新通过四 workspace 类型、完整 Pi **1487/0/3**（1490 测试、132 文件）、受影响共享九文件组合 **112/0/0**（428 断言）、两份原文件完整 lint（Pi210/共享1082文件）。共享组合不是整个共享包全测，重复执行数量不相加。
6. 原有清理器4项测试通过；执行 Pi package 的既有显式 build（含所需共享/retina构建），再 `npm pack --ignore-scripts`。未执行 root 发布/dashboard/Rust/Docker/E2E。源码身份、冷装、类型、lint、完整回归、构建、pack 的独立原始回执在 `logs/mc-archive-*` / `mc-pack-1.*`。

## 正常 npm 装配与安全

- `artifacts/mc-kit` 含 `core/` 八包、`mc/` 真实包及 `install/` 配方。npm 从冻结 C1 配方生成相对 file 锁，147 条原 SDK 图记录不变，新增66条 MC/传递依赖；重复生成锁哈希不变。锁 SHA-256：`7e7785870a9f2162fd188941deab2fbfc9b4f34cb13e619ae33b8c747d7d4fe6`。
- 两个新位置 `validations/mc-pair-a/install`、`relocated/deeper/mc-pair-b/install` 均正常 `npm ci --ignore-scripts --no-audit --no-fund`，没有 overlay、源码链接或现役路径。
- 最终完整扫描每树1594目录：MC24/SDK2545文件集合与字节匹配真实tar，九包各一物理副本；16个公共解析正确；162个实际包与完整锁图来源一致，51个不适用平台的 optional 项缺席。见 `inputs/mc-delivery-final-proof.json` 与 `helpers/verify-mc-delivery.cjs`。
- 两位置真实 packed ESM 入口 default 均为 factory function；sharp 与 onnxruntime-node 可导入。**未调用 MC factory、未构造真实 Pi Session、未下载/运行模型**。见 `helpers/mc-packed-import.mjs` 与 `logs/mc-import-{a,b}-1.*`。
- MC 本身不含生产 shrinkwrap，不虚构包内锁：独立 kit 生产锁图及两个实际安装图的 `npm audit --omit=dev --json` 各零漏洞，回执 `mc-audit-kit-1`、`mc-audit-a-1`、`mc-audit-b-1`。C1 包内锁的安全结论由其既有准入提供。
- 编译依赖另查：main/web/Node-WASM 三个 metadata probe 输出全部22个 dist 文件，与新解包的真实MC tar逐字节一致；原构建入口和参数保留，只改隔离输出/启用metafile。12个可识别精确源包版本的匿名 registry bulk advisory 返回0。见 `inputs/mc-bundle-source-packages.json`、`logs/mc-bundle-advisory-response-1.json`、`helpers/mc-bundle-audit.mjs`。不宣称展开上游 prebundle 的完整 SBOM，也不宣称未来无风险。

## 保留失败与更正

- 两次180秒安装超时发生于四个大型发布包持续下载/解包。复制旧Run成功安装缓存中相同锁版本/SRI的55个公开registry文件并逐字节比对后，由Bun完成正常冻结安装；不复制旧node_modules、不转签旧测试。首次开发图不是“一次不中断冷装成功”；后续独立archive冷装另有通过回执。
- 原文件 Pi lint 初次只有本轮metadata测试一处排版错误，定向修正后通过；共享原文件直接通过。既有11 warnings/1 info和共享1 warning保留，不改规则或断言。
- 更正旧行尾归因：直接git cat-file核2465个上游8aa0c7bf文本blob均无CRLF、与literal archive一致；旧“上游Git blob本身CRLF”的说法错误。旧Record/红回执保持冻结，本轮不使用LF副本替代原文件lint。详见 `inputs/mc-git-line-endings-correction.json`。
- `mc-bundle-audit-1` 把npm清单当成含逐文件SHA而失败，修正为解包真实tar逐字节核对后通过；`mc-admission-1` 误读子测试的1 pass，改为解析末尾父runner完整统计后通过。原失败日志均保留，产品和测试未为此重跑/修改。

## 冻结结论及边界

`artifacts/mc/admission.json` 固定 **ACCEPTED-M1-G1-ARTIFACT**、43份成功命令回执/原日志指纹、源码/SDK/装配证明与保留失败；`artifacts/mc-kit/manifest.json` 固定可移动配方及九包身份。自动汇合实际执行为 `logs/mc-admission-2.*`，独立reviewer为用户裁决跳过（非必需），不是PASS。

本次没有现役配置/安装/进程、真实Session/数据库、Provider或Hermes变更；原develop实现和旧Run/旧制品保留。G2仍需正常Pi discovery、四入口/SDK/Web联合装载、Historian/持久数据迁移及相应生命周期证据；G3和真实请求另行授权。M1闭合不表示P1或整体G1已完成。