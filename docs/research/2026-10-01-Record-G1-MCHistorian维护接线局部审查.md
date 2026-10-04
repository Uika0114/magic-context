# G1 MC Historian／发布后 Embedding 维护接线局部审查

> 2026-10-01 时间点。仅局部源码／已有验证证据准入，不是完整维护、目标 SDK、MC、Artifact、G1 或 reload 通过。

局部 reviewer `sa_b5b776a9-eae1-4951-b9f9-9c56a18443e6` 已完成，返回 **PASS-local**；仅执行七次指定只读读取，未跑命令／测试或访问实际 Session／DB／Provider。前置实施调查保持冻结：[维护接线验证](2026-10-01-Record-G1-MCHistorian维护接线验证.md)。

## 准入输入和边界

正式基线 `8aa0c7bf0c6c831f9e9719e1e224a2bd0034a72f`，候选根为本轮 Run/worktrees/mc。
- `packages/pi-plugin/src/pi-historian-runner.ts:520–524` 的公开 wrapper 计数整个 accepted Promise，guard 在 DB/meta/provider 副作用前。accepted body／final notification／telemetry 的检查范围 `524–1787`。当前源码 SHA256 `37606cb077a6961e5230616e91c384990e0545f51bc0c0db111d0f7550b0ba40`。
- 同文件 `1655–1695` 的 detached `historian_embedding` 持有独立 scope，父返回后仍计数 registration→facts→chunks 至结算；原三条诊断保留，新增 admission rejection 的外层诊断。触发条件仍是已有 `newCompartments.length > 0`，无新 timer／abort／配置。
- `packages/pi-plugin/src/historian-maintenance-wiring.test.ts` SHA256 `cd881879c818bbe327e567fb77d4ac2d4bc1e20b052ffbfec51a07b4ee37b322`，执行实际生产 AST／void statement，busy 前先只读 probe，finally 解 gate／等 idle／公开 resume，无 ledger reset。root raw-scope fake 不执行 publication callback，因此不能称新用例覆盖 DB 发布。
- snapshot-2 的 AST body 保留证明与以上输入绑定：child body 原样，除替换 child scoped statement 外 accepted body 不变。冷却属于此前独立增量，本次不重复判定。

## 原回传与本地验证证据

完整原回传冻结在本轮 Run/reviews/mc09-historian-local.json。reviewer 仅确认所读 green 尾段的 82 tests／6 files／325 assertions；片段未含 pass/fail 汇总，不把未读部分冒称其独立确认。父方实际 `mc-maintenance-historian-green-4.log/.json` 记录 82 pass／0 fail，命令退出 0、未超时；红日志为两健康 controls 通过、六反例失败。旧 44 runner 控制与其他组合用例重叠，不累加；原 publish 控制也不混作新增 coverage。
CRLF source／LF test 的两份检查和开发基线 `mc-maintenance-baseline-typecheck-11` 退出 0；这是旧开发依赖树检查，不能代替固定 C1 `.2` 目标图。父方本轮重新计算两个输入哈希和现有 green／typecheck 回执，结果保存在 `mc-maintenance-historian-review-identity-1.log/.json`。

本轮 Run：`C:\Users\admin\.pi\agent-lab\runs\pi-ecosystem-g1-20260930-160107`。无现役写入、真实模型或启停；剩余完整回归、metadata／锁／构建、目标 SDK 与制品准入留继续实施。
