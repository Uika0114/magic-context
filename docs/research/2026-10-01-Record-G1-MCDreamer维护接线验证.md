# G1 MC：Pi Dreamer 维护接线验证

2026-10-01 的源码／隔离回归时间点证据，写完冻结。**局部实现审查已派发、尚待回传**，不标成完整维护、MC、目标 SDK 图、Artifact 或 G1 PASS。没有启动真实 Pi／Web、读真实 Session／数据库／凭据或调用真实模型；一个验收子进程仅为本任务的测试 Bun。

P=`C:\Users\admin\.pi\agent-lab\runs\pi-ecosystem-g1-20260930-160107\worktrees\mc`；Run 为本轮运行根，正式源码基线 `8aa0c7bf0c6c831f9e9719e1e224a2bd0034a72f`。候选未提交。

## 实现与指纹

- `packages/pi-plugin/src/dreamer/index.ts`：新 registration 在 owner／client／timer 创建前 guard；`dreamer_startup` scope 包含原启动 Promise 及 late cancelled timer cleanup。未来未执行的 timer 不称已接受工作。
- `runPiDreamForProject` 在 `manual_dream` scope 内调用原 body 的 Impl；原 owner-bound 调度及 in-flight drain 保留。client `prompt` 的 `dreamer` scope 覆盖原调用、结果／通知、controller／in-flight finally。暂停不额外 abort 已接受工作；现有退出／owner 失效语义保留。
- `mc-maintenance-dreamer-snapshot-2` 用解析后的 AST leaf tokens 对照正式 HEAD：manual Impl、prompt body、timer options、timer cleanup body 全部相同；不是依靠删除空白来声称全文件相同。`snapshot-4` 从该冻结期望重算两文件，并记录 legacy fixture 的当前 SHA 与实际 diff。

| P 下路径 | SHA-256 |
| --- | --- |
| `packages/pi-plugin/src/dreamer/index.ts` | `adf7021d4fb2925a136fec4cda4623f505f4f1a4d6f68f7ee0c7205bd8726cab` |
| `packages/pi-plugin/src/dreamer/maintenance-wiring.test.ts` | `2e999d443ffdb3506742c4a99aafa1b3c7ee244d5e9d4155eba124bcb9bd1a8d` |
| `packages/pi-plugin/src/dreamer/index.test.ts` | `d5e379a905e9b9df22ce61f0ce9b030ec62dfa905d3c1059dc7c481f2dafe45b` |

生产范围：registration 235–437、manual wrapper／Impl 453–473、prompt 570–699（snapshot-4）。局部 reviewer `sa_749363ed-5911-4cbe-919b-705ea9b0adce` 只读上述范围、八个 AST／VM 用例与指定已有日志；其结果不预记。底层使用已通过的窄 settlement 契约，不保证 Promise identity／subclass，不代替 reload 验证。

## 红绿与检查

- `Run/logs/mc-maintenance-dreamer-red-1.json/.log`：未接线产品上 **2 pass / 6 fail / 13 assertions**。六个暂停／计数反例分别失败，两个正常返回／错误诊断控制通过。busy seal 前先用只读 probe 断言 work kind，红测未走到 idle seal。
- 新测试抽取实际生产函数 AST、转译后在 VM 内执行；provider／scheduler／DB 均为 fake，直接使用公共 ledger，10 秒 lease，finally 释放 gates 并 resume，不复制 Dreamer 算法或增加 reset helper。
- `mc-maintenance-dreamer-green-5`：**66 pass / 0 fail / 0 skip / 234 assertions**，包含 42 legacy Dreamer、8 新接线、11 facade、5 recomp。相互重复的组合不相加。日志／命令／退出完整留 Run，不是 Reviewer 重新执行。
- `mc-maintenance-baseline-typecheck-9` 退出 0；`mc-maintenance-dreamer-biome-crlf-3`、`mc-maintenance-dreamer-biome-lf-3`、`mc-maintenance-dreamer-legacy-biome-1` 分别检查并退出 0，保留既有 CRLF／新增 LF。这是上游开发树检查，不是固定 C1 `.2` 完整目标依赖图。

## Windows 夹具更正与保留失败

- 原 full `green-3` 为 65 pass / 1 fail：OMP synthetic accounting 的 finally `rmSync` 报 EBUSY。改用既有、认可前缀的 test-owned temp helper；原 token／task／harness 断言均保留。helper 的 best-effort 清理**不证明 DB handle 已正确关闭**，没有改产品数据库逻辑。
- 同一日志中的 child 测试虽标 pass，`ps` 实际报不支持 `-o`，不能当进程退出证据。修正为先验证测试 PID 存活，abort／drain 后 Windows 用原生 signal-0 验证不存在；POSIX 保留 ps 且增加调用成功的存活正例，避免缺命令假阳性。finally 总是 abort／等待本测试的 child。当前 Windows 分支通过，POSIX 分支未在本机执行。
- 初次 Biome、snapshot-1 的 naive lexer／template-tail 比较、snapshot-3 的错误环境变量定位失败全部保留；后续分别改正格式和验证器，没有改写原退出状态，也未改产品满足错误 verifier。

## 未闭合边界

仍待本局部审查、historian／reminder 等后台接线、私有 metadata／跨平台 clean、固定目标 SDK 图及完整检查、干净提交／真实 MC 包与实际装配；真实 Runtime、旧库迁移、模型效果和现役操作保留后续 Gate。