# G1 MC：维护底层窄契约与 detached recomp 局部审查

2026-10-01 的源码／局部验证时间点证据，写完冻结；**不是完整维护接线、目标 SDK 图、MC、Artifact 或整体 G1 PASS**。本轮没有访问真实 Session／DB／凭据、启动真实 Pi／Web 或调用 Provider。

候选：`C:\Users\admin\.pi\agent-lab\runs\pi-ecosystem-g1-20260930-160107\worktrees\mc`（以下记为 P），HEAD `8aa0c7bf0c6c831f9e9719e1e224a2bd0034a72f`，未提交。固定私有输入 `fc3da3f8b181e5b62290c475ec0edeb9d6b6da05`；Run 为上述候选的本轮 Run 根目录。

## 结论和审查边界

- 最初 reviewer `sa_4f51a111-0880-42cf-9d71-74294aab9b6c` 返回 **PARTIAL**：支持 ledger／facade 的实现证据，但原“保留返回 Promise”表述过宽；该回执不改写为通过。
- 将契约收窄后，独立只读 consultation 返回 **PASS-MC09-FOUNDATION-NARROW-LOCAL**：不变更产品来保留对象身份，不新增 Promise 跟踪组件。
  - 同步 hook 直接保留结果与同步 throw；callback receiver／参数和注册返回的 unsubscribe 直接转发。
  - 异步包装保留标准 Promise settlement 值／rejection reason／等待语义，计数覆盖到完成；**不保证 Promise 对象身份、subclass、自定义字段或任意 thenable 形状**。
  - reviewer 对同步异常及异步 rejection identity 的判断来自实现，不冒称已新增这些 facade 用例。
- reviewer `sa_ab3bc92b-521d-4f25-80a6-841471a6494c` 返回 **PASS-MC09-RECOMP-LOCAL**：暂停 guard 在创建 controller、注册 raw provider、写入状态之前；计数覆盖 work 和 finally 中的 map identity cleanup、状态清除、raw unregister、最终通知。保持原 error catch、abort、Session drain。
  - 新测试直接在最终通知中观察 busy，但没有逐项独立观察 raw slot／status flag；这些清理顺序由源码审查支持，不夸大运行证据。

## 受审源码与指纹

以下 SHA-256 由 `Run/logs/mc-maintenance-local-receipt-hashes-2.log` 重新计算，并与冻结 snapshot 的实际 JSON 比较，而非从文字摘要手抄期望值。

| P 下路径／入口 | 范围 | SHA-256 |
| --- | --- | --- |
| `packages/plugin/src/features/magic-context/pi-maintenance.ts`，`PiMaintenance.runValue/control`、shared ledger | 全文 116 行 | `3e962cc30cefa213de32d6bb9d8389cb43a509eb3f09f67f3c44222fd231b8bf` |
| `packages/plugin/src/features/magic-context/pi-maintenance.test.ts` | 全文 166 行 | `e0d2df04c5e509fd17ab0a5d69fc0b919f972071a495d49250a4a237038a8a78` |
| `packages/pi-plugin/src/maintenance.ts`，`registerResponder/withPiMaintenance` | 全文 100 行 | `33e608dc086594b871cfc8117cc2bc91d61315437585039654f8047b8069bf9f` |
| `packages/pi-plugin/src/maintenance.test.ts` | 全文 283 行 | `ce8e117cfd1222925a28eb78ffe01d33556f7dfc730d445f728c8f3e769f984c` |
| `packages/pi-plugin/src/pi-recomp-runner.ts`，`spawnPiRecompRun` | 全文 113 行；入口 73–113 | `748869d85a1ebdc31c388abf1c577ccb4c8e6b6ab0da56778373636bd34af533` |
| `packages/pi-plugin/src/pi-recomp-runner.test.ts` | 全文 184 行 | `e21dc7b550211ac7761ce4e91ac18a671c7a3644b549ea840ea8ee27f39626e1` |

共享 ledger 的 789 个非 trivia token 与私有输入相同；recomp 产品全文经 LF normalization 后与固定私有输入相同。对应证据为 `mc-maintenance-foundation-snapshot-2.log`／`mc-maintenance-recomp-snapshot-2.log`。RPC responder 只在 RPC session_start 后激活，shutdown 后保留 scalar 生命周期与共享计数，不持有 loader／Session；没有新增 timer、schema 或 Web coordinator。

## 已有验证

- `mc-maintenance-core-green-2`：12 pass / 0 fail / 31 assertions；`mc-maintenance-api-green-2`：11 pass / 0 fail / 64 assertions。
- `mc-maintenance-recomp-red-2`：未接线旧基线 3 pass / 2 fail；两个真实反例为新根未拒绝、detached 工作未记 busy。
- `mc-maintenance-recomp-green-1`：三文件组合 **28 pass / 0 fail / 116 assertions**，包含上述 23 个底层用例，不重复累加。singleton 测试只在 busy 时 seal；finally 先解 gate／drain 再 resume，避免 idle sticky seal 污染后续测试。
- 两份底层 Biome 和 `mc-maintenance-recomp-biome-crlf-3` 退出 0。保留原 CRLF；底层有 9 项测试及 1 项旧 ledger 的 non-null 警告，不称零告警。
- `mc-maintenance-baseline-typecheck-2`：开发基线 Pi 包类型检查退出 0，仍是上游开发依赖，不等于 `.99.1` 完整图。
- `mc-maintenance-target-types-1`：两份底层源文件和不执行的 public-contract witness 对 C1 `.2` 的公开 `.d.ts` 做 strict/noEmit/skipLibCheck 窄检查，退出 0；未 import／spawn CLI 或 Runtime。SDK metadata SHA 为 `79ce3f25ec7552fd537dcaf7ba903690eed85d17c8a50a47a28906215e8de8c3`。

所有命令在 `Run/logs/<name>.json`／`.log` 保存实际参数与退出，原失败不覆盖：printer／EOL 比较失败、错误 fixture import、格式失败，以及本轮 `local-receipt-hashes-1` 手抄错误期望哈希导致的失败。后者通过直接读取冻结 snapshot 再重算六个文件纠正，产品未为满足指纹而改动。

仍待：factory、startup、embedding、message-index、dream-timer、historian／dreamer 完整接线及回归；目标 SDK 依赖图、全量检查、私有分发／跨平台构建、干净提交和真实候选包。上述两个局部 PASS 不代替这些 Gate。