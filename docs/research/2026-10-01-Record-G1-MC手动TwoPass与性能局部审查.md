# G1 MC 手动 two-pass 与共享性能局部审查

2026-10-01。前序：[迁移时间点](2026-10-01-Record-G1-MC手动TwoPass与共享性能迁移.md)。三个独立只读小范围审查均返回明确局部 PASS；不是目标 SDK、typecheck、完整 MC、Artifact 或 G1 gates 通过。

Run：`C:\Users\admin\.pi\agent-lab\runs\pi-ecosystem-g1-20260930-160107`，基线 `8aa0c7bf0c6c831f9e9719e1e224a2bd0034a72f`。主方逐项计算三个 snapshot 内共八个输入文件的当前 SHA，均与派发时一致。审核者只读既有材料，没有重新执行测试；规范回执位于 Run/reviews，运行日志不进源码仓。

- **MC-04 / PASS-M1b-LOCAL**：reviewer `sa_85894df1-c300-4c90-9fd8-2cc33c6b6fde` 完成九次有界读取。四行产品增量仅配置传播；runtime false/undefined 不泄漏为 boot true，各 chunk 传真实值，既有 ownership/publish/editor 不变。测试使用实际 AST 和注册 command handler；30 项相关组、四项原 editor 结果支持局部判断。回执 `Run\reviews\mc-twopass-local-review.json`，snapshot `mc-twopass-snapshot-1.log`。
- **MC-07 / PASS-MC07-LOCAL**：reviewer `sa_5be25e11-3141-4d49-aa28-fc51479319d0` 明确完成六项指定读取。4096/4095 非末块与严格推进保证无无限循环或文本损失，有效 surrogate pair 不拆，allowedSpecial/loader/fallback 不变，12 项测试与预算反例支持局部判断。回传同时附带 `Connection error.`；主方读取 retained run，确认 state=completed 和已返回的明确 PASS，但完整保留此传输诊断，不把它冒充无告警回执。回执 `Run\reviews\mc-tokenizer-local-review.json`，snapshot `mc-tokenizer-snapshot-1.log`。
- **MC-08 / PASS-MC08-LOCAL**：reviewer `sa_5b61dcbb-f1fa-4116-9b4e-0f26eb268faf` 完成七次读取。新 classifier 条件与旧逻辑等价，两个 keyed regex 的边界与捕获组、nested inline secrets 和旧 placeholder 标签正确；scalar、Provider-shaped 和 shareability 规则未变，counter probe 在 finally 恢复。17 项结果和有限合成比较支持局部判断，不外推所有文本的形式证明。回执 `Run\reviews\mc-redaction-local-review.json`，snapshot `mc-redaction-snapshot-1.log`。

长文本分块不是整串 BPE 等价，也不承诺整次调用耗时或彻底解除冻结；脱敏比较不是任意输入的全等证明。Bun 回归仍在固定官方开发树（Pi dev 0.83.0），不是完整 Pi 0.99.1 验证。恢复／冷却／维护、目标 SDK 与完整检查、clean commit／构建／实际包仍待完成。未运行真实 Provider、读取现役数据或部署。