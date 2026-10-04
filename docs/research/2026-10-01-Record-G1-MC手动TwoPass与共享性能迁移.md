# G1 MC 手动 two-pass 与共享性能迁移

2026-10-01。范围：MC-04、MC-07、MC-08 的候选源码与局部模拟回归。三个小范围 reviewer 均已派发，记录本时间点的结果，不提前视为通过；不是 M1、目标 SDK、Artifact 或 G1 准入。

Run：`C:\Users\admin\.pi\agent-lab\runs\pi-ecosystem-g1-20260930-160107`，候选 `Run\worktrees\mc`，正式上游基线 `8aa0c7bf0c6c831f9e9719e1e224a2bd0034a72f`。仅迁移私有 `fc3da3f8`／`e0610ad6` 已记录必要行为；原 develop 实现、现役、旧数据库与模型请求均未动。前序 MC-02/03 见 [局部审查](2026-10-01-Record-G1-MC首批局部审查.md)。

## MC-04：手动 wrapup 接线

- `packages/pi-plugin/src/index.ts` 的唯一 wrapup 注册，boot 和 runtime 两条配置路径均传 `historianTwoPass`；runtime 使用当前项目解析结果而不是启动时的副本。
- `commands/ctx-wrapup.ts` 增加可选依赖字段，每个手动 chunk 向既有 `runPiHistorian` 传 `twoPass`；尊重 undefined/false/true，不强制 editor、不改自动 Historian 和既有 editor 实现。产品增量仅四行。
- 12 项新用例：真实生产 AST 的 boot/runtime 字段与假 API 调用实际 command handler，每个 chunk 验证该值。未修复反例 `mc-wrapup-twopass-red-1`：10 fail / 2 健康控制 pass；修复后完整相关组 `mc-wrapup-twopass-green-2`：三文件 30 pass / 0 fail、118 assertions。含既有信号用例，不把重跑数量相加。
- `mc-existing-editor-regression-1`：既有 historian.two_pass 四项回归通过，覆盖关闭、有效 editor、无效 editor 回退 draft、第一遍与 repair 失败不运行 editor。runner 均为假实现，未请求模型。
- `mc-twopass-biome-crlf-3` 三既有文件检查通过；`mc-twopass-biome-lf-2` 新测试检查通过。原失败日志保留，未运行自动格式化。
- 指纹、四行差异：`Run\logs\mc-twopass-snapshot-1.log`。手动 two-pass 局部审查已派发，本时间点待回传。

## MC-07：有界同步分词输入

- `packages/plugin/src/hooks/magic-context/read-session-formatting.ts` 的 `estimateTokens` 迁移既有 4096 UTF-16 code-unit chunk 机制；有效 surrogate pair 不跨块，全部输入参与估算。保留 `allowedSpecial="all"`、原 lazy loader 和失败后确定性 heuristic latch，不增加配置、依赖或新调度器。
- 分块是长文本近似计数，不承诺等于整串 BPE，不承诺整个调用耗时，也不是彻底消除冻结。短文本保持原计数，空输入仍为零。
- `estimate-tokens.test.ts` 保留原四项，添加三项真实 tokenizer 短／长／surrogate 检查和五项注入编码器的文本完整性／每块预算检查。spy 复用实际 lazy require 分支的公开构造器，finally 恢复；原 red-1 错误选中 ESM 构造器属于夹具失败，不算有效反例。
- 有效未修复反例 `mc-tokenizer-bounds-red-2`：三项长输入预算失败、两个短／空控制通过。`mc-tokenizer-bounds-green-1`：12 pass / 0 fail、121 assertions。`mc-tokenizer-biome-crlf-2` 使用共享包自身 Biome 2.5.1、显式 config-path 检查两文件，退出 0。
- 指纹／产品差异 `mc-tokenizer-snapshot-1.log`：source SHA256 `b3c623eb8cb200682d45d45f140d6445fff6017ccb100d683f068cc2ae5e86a4`，test `23a93812b75ce51a8008204962557c941ddafb9d533eeeabf7354ea02d819d42`。局部审查 `sa_5be25e11-3141-4d49-aa28-fc51479319d0` 派发时待回传。

## MC-08：脱敏重复扫描优化

- `packages/plugin/src/shared/redaction.ts` 迁移既有右侧有效 secret segment 判定，避免每个 secret segment 重走全部后缀；quoted/assignment 两个 key-shaped regex 先 lookahead 判断，再一次消费 key。assignment 使用既有负向边界机制，不在每个 dash/dot 重试；保留旧 leading-punctuation placeholder 标签。
- 原 secret words/qualifiers、value-shaped Provider 规则、scalar 豁免、nested config 和 shareability 规则均未扩张；不新增 Provider 文案名单或诊断采集。仅测试内虚构敏感样式值，不读取密钥。
- 新 classifier 操作计数反例：101 segments 原代码调用 secret regex 5151 次，超过线性预算 303；`mc-redaction-classifier-red-1` 退出 1，修复后通过。`mc-redaction-green-1`：17 pass / 0 fail、42 assertions，含未删的原十项、长 key、nested inline secret、leading punctuation、nested scalar。
- `mc-redaction-compatibility-1` 将实际基线与当前 TS 转译后在 Node VM 比较；OS/HOME 是虚构实现，仅保留 node:os 依赖。33710 项 classifier 和 269680 项短合成文本输出比较零差异。这不是所有可能字符串的形式等价证明，也不是耗时 SLA。命令与生成结果保存完整回执。
- `mc-redaction-biome-crlf-1` 使用共享包自身 config 检查两文件，退出 0。`mc-redaction-snapshot-1.log` 固定 source `06254d572c01e455cd7b03fba02804f7759525247f211f3ac2155c27d76a2381`、test `6fbe97ca4e28cbdd7bb72522e60c155fc43d6cbefe6db1c9b73361c5619271e7`。局部审查 `sa_5b61dcbb-f1fa-4116-9b4e-0f26eb268faf` 派发时待回传。

## 仍未闭合

这些 Bun 回归使用固定官方开发树、隔离 Bun 1.4.2 和既有 test preload／临时 HOME/XDG，全部安装脚本禁用；Pi dev 基线仍是 0.83.0。不要外推为完整 Pi 0.99.1 或共享核心制品通过。

恢复／物化、失败冷却、维护暂停、Windows 构建清理、目标 SDK 图和 typecheck、完整非 E2E 共享／Pi 集、干净 commit、archive 构建、实际包及依赖审计仍待完成。三个局部 reviewer 的结果写后续回执，本 Record 冻结。未提交或打包 MC，未启动服务、真实 Pi/Provider 或 Hermes；G1 尚未完成。