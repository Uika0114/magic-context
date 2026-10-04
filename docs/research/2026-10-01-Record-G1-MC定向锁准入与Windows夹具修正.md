# G1 MC 定向锁局部准入与 Windows 测试夹具修正

2026-10-01。只记录本轮源码／隔离测试进展，**完整 MC、固定 C1.2 消费者图、Artifact 和 G1 尚未准入**。

## SDK 定向锁局部审查

- reviewer `sa_a1d5ca83-11f3-4fac-b375-cd894824a3fd` 返回 **PASS-local**；仅完成指定七文件只读审查，没有运行命令或 SDK。验证 version-scoped 八条规则、旧 aliases 保留、实际根配置驱动的 Bun guard，以及完整路径级锁深比较；不外推冷安装、运行图或制品。
- 父方 `mc-scoped-lock-review-identity-1` 复核五份冻结输入未漂移、锁 SHA 仍为 `67f8ef6b05523d99ff4f9cb1fb5b9833ad48ab04159a41bf0f017b7145f088b9`。摘要回执在 Run/reviews/mc01-scoped-sdk-lock-local.json；原结果保留截断边界，不补写未收到的评语。
- 原完整 Pi 包初验仍是 1425 pass／61 fail／3 既有 skip，不将局部审查或定向绿结果改写成全量通过。失败逐项索引补入 `logs/mc-target-pi-tests-1-failure-inventory-2.json`；旧索引没有文件归属，旧版本留存。

## 七个已定位的夹具失败

1. `pi-harness-kind.test.ts`、`dreamer/pi-session-api.test.ts` 两个 Windows file symlink EPERM：复用既有 subagent runner 测试的目录 junction 机制，POSIX 文件 symlink 分支保留；realpath、CJS 拒绝和实际 loader 标记等原断言均保留。
2. `session-cleanup-wiring.test.ts` 两个源码 regex 对 CRLF 不兼容：读取源码后只统一逻辑换行，原 shutdown 位置／session cleanup 断言不变；产品源码未改。
3. `pi-write-contention.test.ts` 三个 teardown EBUSY：先复现 `mc-write-contention-fixtures-red-1` 0 pass／3 fail，再复用现有 test-temp-dir 的安全注册清理机制。白名单只增加这三个测试自己的前缀，新增三项清理正例；不扩大为任意目录清理。
4. Node 夹具的三处 `.pathname` 改为标准 `fileURLToPath`，保留真实 Node SQLite busy timeout、事务竞争、hash／pending marker、不提前消费和 elapsed>=80 的断言。finally 等待自己的子进程退出后再关闭连接。清理是既有 best-effort 机制，**不等价于证明 DB 关闭正确性**。

- `mc-windows-fixtures-green-1` 首三文件组合 **43 pass／0 fail／80 assertions**；最终 `mc-windows-fixtures-final-1` 四文件 **46 pass／0 fail／88 assertions**，包含修正后的三个 SQLite／Node 用例。不是与前组相加的新覆盖。
- `mc-write-contention-shared-fixture-tests-1` 三项新增目录归属／清理正例及两个原测试，**5 pass／0 fail／12 assertions**。相关 Biome 检查通过，首次 import 顺序失败留存，修正后 `biome-pi-2` 通过。
- `mc-target-dev-typecheck-2` 在公开 `.99.1` 冷开发图重跑原整仓类型检查，四个 workspace 通过。不是私有 C1.2 字节或完整运行图证明。
- 所有修正只在独立候选和其隔离源码副本；`mc-windows-test-delta-1/-2` 与 `mc-write-contention-test-delta-1/-2` 逐文件验证副本旧 SHA、候选新 SHA，再同步这些自有任务文件，不重新安装或 overlay SDK。

## 未准入与下一动作

- 尚未重跑完整 Pi 包；**不能据定向修复把 61 简单减为 54 或声称全量失败清零**。维护 reservation 跨测试干扰、host fail-closed 身份、SDK wire、golden 及恢复契约仍需逐项核对。
- `mc-windows-bun-selfkill-1` 的自有合成子进程证明固定 Bun Windows 自 SIGKILL 返回 status=1、signal=null，没有执行 kill 后标记；尚未改动 ADV 恢复测试或将此证明外推为真实 Pi kill／恢复验收。
- 不使用全局 reset、跳过或删除断言造绿；所有原失败及新命令回执、源码指纹均保存在 `C:\Users\admin\.pi\agent-lab\runs\pi-ecosystem-g1-20260930-160107`。
- 没有改现役配置、reload、启动真实 MC 或调用 Provider；MC 尚未提交、构建交付，也未进入 G2。