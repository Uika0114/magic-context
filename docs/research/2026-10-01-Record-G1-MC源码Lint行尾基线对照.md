# G1 MC 源码 Lint 行尾基线对照

2026-10-01 UTC。本轮为源码静态检查口径调查，原始命令和红回执保持不变；不修改Pi/plugin原源码或规则，不代表实际制品／正常私有安装／Runtime／G1通过。最后纠正审查回执见 [固定C1最终SDK局部审查](2026-10-01-Record-G1-MC固定C1最终SDK局部审查.md)。

证据根 `C:\Users\admin\.pi\agent-lab\runs\pi-ecosystem-g1-20260930-160107`（Run）。官方对象 `8aa0c7bf0c6c831f9e9719e1e224a2bd0034a72f` 直接git archive解包，不安装模块。候选验证副本来自已核验C1胶囊的2720份源码快照。

- `mc-c1-{pi,shared}-lint-1` 在脚本内Bun版本门禁退出1，lint未执行。隔离父进程PATH前置Bun1.4.2后，`-lint-2`实际检查210／1082文件，198／1079 errors；不改变全局Bun，也不删除门禁。
- 同一实际Biome2.5.1、相同配置和完整检查范围，原始官方archive的198／1079文件也分别198／1079 errors，全部 `category: format`。Git blob中的样例源码CRLF计数等于全部换行数。不是候选新增语义lint错误。
- 官方2703份文件和候选2720份文件分别复制至纯验证目录；文本只CRLF→LF，其他二进制字节不变。所有候选文件集合与快照完全相同，每份原源码SHA仍相同；所有2482份选定文本UTF8 round-trip恒等，排除替换非法UTF8伪差异。没有node_modules／Git／符号链接混入副本。
- 官方LF完整检查：Pi198文件／共享1079文件，均退出0、0 errors（Pi2 warnings＋1 info；共享0 warnings）。候选LF完整检查：Pi210文件／共享1082文件，均退出0、0 errors（Pi11 warnings＋1 info；共享1 warning）。告警不称零；原始红命令不标绿。

验证器源码 `Run/helpers/mc-lint-lf-proof.cjs`：`filesIn`完整集合、源SHA与逐文件规范化恒等、官方全error分类、候选全零error与官方LF复验。SHA `38a198903747c701452599c59db7248210fdf476a980b51a2525dff9981b6e5c`；`logs/mc-lint-lf-proof-1.json` SHA `7aa3482fce61d836b87dddc7b918fadabddbc19443f8f968cd11dcdb90b5785a`，补充 `mc-lint-lf-utf8-proof-1`。比较器第一次因错用root Biome路径失败并保留；`mc-lint-baseline-compare-2`使用各包实际工具入口、机器可读reporter及真实receipt。

候选已在本轮补齐原私有FORK目的页（无版本／实施状态）、新PATCH净差异入口，README与Unreleased同步。FORK首轮等价检查只发现EOF少一空行，已补齐；新等价与本地链接检查通过。目的正文不变，没有并入原develop。

**2026-10-02 UTC收口：PASS-MC-LF-LINT-LOCAL**。Reviewer `sa_03026d87-cb02-4d84-a8ac-b582cf7611c7` 仅读指定三文件，认为该canonical-LF方法可作G1 SOURCE的本地静态检查；不是原始直接lint、Artifact、完整MC或G1 PASS，不作跨环境保证。没有重跑底层raw／candidate receipts或UTF8检查实现，限制原文保留。父方已重算三输入SHA无漂移，摘要与指纹在 `Run/reviews/mc-lf-lint-local.json`。原始CRLF失败仍是红色。

同时已在受控C1开发胶囊运行 `mc-c1-build-preflight-1`：精确Bun1.4.2含nested PATH、已审Pi build入口退出0且未超时，生成三个entry／chunks与transformers输出，不启动Runtime或下载模型。`mc-c1-dev-typecheck-2` 四workspace在同一精确PATH再次通过。它们是未提交源码的预检，不替代clean commit的archive构建，也不是正常安装／MC制品准入。此Record冻结时尚未提交、archive构建或产出MC制品；后续另立交付记录，现役未动。