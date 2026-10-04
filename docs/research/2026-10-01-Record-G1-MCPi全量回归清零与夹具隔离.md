# G1 MC：Pi 全量回归清零与测试隔离

2026-10-01（UTC）。公开 `0.99.1` 冷开发图的完整 Pi 包回归已清零；**不是固定私有 C1.2 图、完整 MC、Artifact 或 G1 准入**。候选仍在正式 `8aa0c7bf0c6c831f9e9719e1e224a2bd0034a72f` 的 detached worktree，未固定新提交或打包。

Run：`C:\Users\admin\.pi\agent-lab\runs\pi-ecosystem-g1-20260930-160107`。本文中的源码路径相对 Run/worktrees/mc；冷验证目录为 Run/capsules/mc-target-dev/source。完整日志／验证脚本留 Run，不进入源码 Git。

## 实际全量与检查

- 第一轮 1425 pass / 61 fail / 3 skip；第二轮 1440 / 47 / 3；第三轮 `mc-target-pi-tests-3` 实测 1469 / 18 / 3。旧退出1与失败日志全部保留，不按定向数量推算全量结果。
- 第四轮 `mc-target-pi-tests-4` 直接调用隔离 Bun 1.4.2 的 `bun test`，依既有 Pi preload：**1487 pass / 0 fail / 3 既有辅助子进程 skip，1490 tests、132 files、82221 assertions、140.25秒**。2026-10-01T21:30:58.380Z 至 21:33:18.823Z，真实退出0、未超时。三个 skip 是 A restart child、F pure replay child、removal marker child，未新增跳过。
- `mc-target-dev-typecheck-7`：原整仓四 workspace 类型检查通过；`mc-host-factory-fix-biome-3`：本轮五份测试检查通过。各命令回执均 code=0、timedOut=false；这不是共享核心完整回归或私有 SDK 字节准入。

## 本轮测试隔离修正及定位源码

- `packages/pi-plugin/src/dreamer/pi-session-api.test.ts` 的 memoization fixture 原只在 beforeEach 清理，最后一个 fake host 泄漏给后续 primer／retrospective。增加同一现有 cache 的 afterEach 清理，产品 resolver 不变；原三文件组合从29 pass / 2 fail 转为31 pass / 0 fail。
- `packages/pi-plugin/src/config/index.test.ts` 的 `withHome`／afterEach 同时设置、恢复 synthetic USERPROFILE 与 HOME/XDG，符合 Windows 的既有 home resolver；原配置内容与断言保留。
- `packages/pi-plugin/src/issue-485-replay-gate.test.ts` 只把 checkout CRLF 规范为逻辑 LF 后验证原固定 SHA；`.gitattributes` 为唯一参考 JSON 增加 LF 规则。未改 SHA pin、参考 fixture 内容、kill/replay/served-array 产品代码；proof 验证逻辑LF与基线完全相同。配置／重放组合34 pass / 0 fail / 1既有辅助skip。
- `packages/pi-plugin/src/index-env-guard.test.ts` 与 `index-in-process-latch.test.ts` 的 beforeEach 用**已有 test seam**设定过期 quiet window，afterEach 等实际公共 ledger 的已接受 startup/index 任务结算、断言 idle，然后才恢复环境／删除自有目录。没有 reset ledger、丢 reservation、修改产品120秒等待、pause/seal或全局任务取消。
- 上述 latch 的真实合成 child 先 signal-0 证明活着，shutdown 后 Windows signal-0 证明退出；POSIX 原 ps 路径保留。lease 断言不变，failure cleanup 只结束自有 child 并等待 close；POSIX 分支未在本机执行。
- 只读 preload probe 的 `mc-ledger-watch-prefix-1` 明确记录第一个 env-guard full factory 留下 startup_maintenance、latch Session 测试又留下 message_index，后续 recomp 的两项断言失败（31 pass / 2 fail）。修正后的原五文件顺序33 pass / 0 fail / 193 assertions，final public probe blockers=[]；这是自然结算的证据，不是清空计数制造通过。

## 指纹、审查与诚实保留

- `logs/mc-final-test-isolation-snapshot-1.log` 保存六份实际源代码输入 SHA 与相对固定基线的250行 diff；`mc-final-test-isolation-proof-1.json` 验证六输入与冻结 delta／冷目录逐字节一致、参考 JSON 逻辑LF未改，并绑定五个真实成功命令的 receipt/log SHA。
- `mc-host-isolation-test-delta-1/2` 和 `mc-factory-test-isolation-delta-1/2` 记录守卫后 staging；格式调整的 recursive non-import AST kind/identifier/literal 完全一致。初次漏写 XDG if guard 的 syntax error、formatter失败及验证 helper 的先期错误均保留，后续修正不覆盖其退出状态。
- 一次误用 `bun run test` 在脚本内解析到全局 Bun1.3.14，floor 在执行测试前拒绝；`mc-target-pi-full-4` 原失败保留，不能混作第四轮测试结果。实际第四轮使用 `mc-target-pi-tests-4` 的固定绝对 Bun 入口与直接测试。
- 六项最后隔离输入的独立局部审查已派发 `sa_f2d83112-9886-4970-8f93-df716823e150`，**尚未回传**。此前 SQLite/context 夹具组的审查亦未采纳为已通过；不以完整测试绿代替审查。

后续：固定 C1.2 实际 SDK/消费者图、共享核心受影响回归与必要完整检查、archive 构建／真实制品及最终审查。没有读取现役凭据／Session／数据库、启动真实 Pi/MC、reload 或请求真实 Provider；G1 继续进行，G2 未开始。