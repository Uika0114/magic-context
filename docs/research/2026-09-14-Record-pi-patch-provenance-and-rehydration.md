# Pi 私有 Patch 来源、两端风险与 R1 对照测试（2026-09-14）

## 核对范围

- HEAD：`e0610ad6a78168b5dd96b5b4611edb874071a389`；选定上游基线：`4e429da9fe69a9aa1adc1d8ed65d1b0169681efb`。未 fetch，不评价远端最新实现。
- 用户确认恢复本身必要，授权补 R1 测试；未批准改变恢复范围、删除 CLI 分支或改变错误分类。工作树中已有本轮前的 README / CHANGELOG / PATCH 文档改动，全部保留。
- 本轮增加一个测试文件、修正既有测试注释并更新源码文档；没有修改生产 TypeScript、依赖、包版本或现役安装。源码提交来源不能证明用户逐条有意设计过实现细节。

## 来源证据

| 争议 | 上游已有 | 本地增量 | 定位 |
| --- | --- | --- | --- |
| R1 全 pending ops 恢复 | pending ops 存储、deferred/flush 信号、Pi marker 恢复与多 Session 基座 | 启动遍历当前 harness 的全部 pending ops 并发 flush-grade 信号；手动 wrapup 改发该信号 | `19a7d2b274f90fd3e57e1e6115f1b44b28720ab3`；`packages/pi-plugin/src/index.ts:startPiMagicContextRuntime`、`commands/ctx-wrapup.ts`、共享 `storage-ops.ts:getSessionsWithPendingOps` |
| R2 CLI 兼容链 | `require.resolve` + `dist/cli.js` + PATH 兜底；当前 Pi/OMP CLI 识别；无 shell 启动 | package `bin` 优先、宿主/模块物理祖先搜索、双包身份搜索、bundled CLI 识别；无效 bin 后仍尝试已知路径 | `5acdb77fba574654e071561df2ca358c19c4470f`；`packages/pi-plugin/src/subagent-runner.ts` |
| R3 错误文案特判 | `isTransientHistorianPromptError` 按 429/rate limit/timeout 等字符串分类；同模型最多两次短重试与 fallback | 在该分类函数开头增加 `model_cooldown` 不短重试这一 guard | `e0610ad6`；`packages/pi-plugin/src/pi-historian-runner.ts` |

核对命令包括基线至 HEAD 的指定文件 `git diff`、上述 commit 的 `git show`、基线文件 `git show <base>:<path>` 和 `git log -S`。特别是 R2 不能把整个兼容链算成新补丁；R3 不能把整套字符串判断算成本地发明。R3 删除单条 guard 不等于删除持久失败冷却；后者是另一段本地防冻结机制。

## R1 新增对照测试

文件：`packages/pi-plugin/src/startup-rehydration-context.test.ts`。

- 两个 case 都先让 A 处理消息、排入后台 drop 并发 deferred 信号，设置有效 59m TTL、低压力；确认操作仍等待。A 全程不 clear/restart。
- 对照组：只注册 B 的 context handler；B 正常处理自身消息，A 的操作仍等待。
- 实验组：同样注册 B，再执行当前启动的 `getSessionsWithPendingOps` + `signalPiPendingMaterialization` 序列；A 被置为 flush-grade，B 不消费 A 的操作，A 下一次低压 context pass 排空操作。
- 两组使用真实 SQLite 内存 DB、查询/信号函数及 context handler；复用现有 `test-utils.test.ts`。启动序列仍由测试重放，完整 Extension/AgentSession factory 没有被调用，其生产接线由既有 `startup-rehydration-signals.test.ts` 源码断言辅助覆盖。
- 这证明组件级跨 Session 时间安排效应，不证明真实多 AgentSession 生命周期或服务端缓存费用；也不是 A 的内容混入 B。测试名和注释明确这是现状刻画，不把全量策略变成永久需求。
- 原单 Session 清信号后恢复测试、手动 wrapup 的 flush-grade 接线测试保留；既有测试注释删除了“新 runtime 所以 provider cache-free”的无依据推断。生产注释/行为本轮未改。

## 验证证据

Windows，Bun `1.3.14`，Node `24.16.0`。测试从 `packages/pi-plugin` 运行，使用 `env -i` 白名单启动；临时 HOME / USERPROFILE / APPDATA / AgentDir / SessionDir / XDG_CONFIG_HOME；包的 `test-preload.ts` 再固定临时测试 DB 和 XDG_DATA_HOME。只使用虚构消息，没有凭据注入、Provider 请求、Pi/Next 进程或现役数据。

```sh
bun test src/startup-rehydration-context.test.ts src/startup-rehydration-signals.test.ts src/context-handler.test.ts src/commands/ctx-wrapup-signals.test.ts --test-name-pattern 'startup rehydration|low-pressure pass after startup rehydration|/ctx-wrapup signal contract' --timeout 15000
bun test src/startup-rehydration-context.test.ts --timeout 15000
```

- 相关筛选：8 pass、0 fail、100 filtered out、41 assertions；filtered 不是平台 skip，也不代表全量 suite 通过。
- 新文件单独进程：2 pass、0 fail、26 assertions，排除依赖另一测试文件先加载的假通过。
- 两个涉及的测试文件 Biome check 通过；首次检查新文件仅报两处换行格式，已按既有格式修正。
- 独立 reviewer 只读审查为 PASS、无阻塞：确认对照有效、生产机制匹配、A 不被重建、B 不消费 A 队列，以及完整装载/缓存费用未验证的声明准确。reviewer 未运行测试，运行结果来自父代理上列命令。
- 未运行 package `typecheck`（会先生成构建输出）、全量 suite、构建、安装、reload、真实模型或缓存费用验收。

## 两端风险判断（评估，不是用户裁决）

本记录暂用：P0 灾难性安全/不可逆数据损坏；P1 核心可用性严重受损；P2 有界功能/成本回归；P3 维护与清晰度。风险级别不等于当前已发生的事故级别，也不等于实现工作量。

| 争议 | 保持当前实现一端 | 过度收窄/删除一端 | 建议 |
| --- | --- | --- | --- |
| R1 | P2：后台队列可提前物化已被组件测试证实，费用影响未验证 | P2：删除整个恢复会重新破坏低压力重建后的物化承诺；若因此阻塞依赖该恢复的长 Session，可升 P1，不能预先当成全局故障 | 保留恢复，下一步验证完整多 Session 生命周期与最小收窄方案，不直接删除 |
| R2 | P3：额外兼容分支的维护负担；损坏 manifest 选错残留入口属于未复现的条件性 P2 | P1 风险：撤掉整个本地 resolver 会失去受支持的 0.84.4 embedded-host 路径；只删已证明不支持的旧分支不具有同样级别 | 先列支持布局，不为少几行代码删除有效解析 |
| R3 | P3：单条文案特判的鲁棒性维护；没有证据表明应立即重构 | P2：单删 guard 或文案漂移可恢复无效短重试，最多两次短重试/模型，不是无限循环；笼统拒绝所有429也可能错过短暂限流后的成功 | 暂留 guard，补分类样例前不扩展文案名单或新建错误体系 |

本次没有证据把任一项定为 P0。上述 P1 均有明确触发条件，不能用“最坏可能”把所有维护建议升级为紧急修复。
