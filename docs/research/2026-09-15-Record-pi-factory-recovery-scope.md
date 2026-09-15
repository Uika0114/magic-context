# Pi factory 与同进程 reload 恢复范围（2026-09-15）

## 边界与新增证据

- HEAD `e0610ad6a78168b5dd96b5b4611edb874071a389`，包 `@uika0114/pi-magic-context@0.40.1-uika.6`，目标 Pi `0.84.4`。延续 [前次组件调查](2026-09-14-Record-pi-patch-provenance-and-rehydration.md)，旧 Record 不回写。
- 本轮只增加 `packages/pi-plugin/src/index-in-process-latch.test.ts` 中一个现状刻画用例及相关 imports，不改生产恢复逻辑；原有工作树改动保留。
- 新测试调用真实 `magicContextPiExtension` factory；ExtensionAPI 由既有 counting/event fixture 模拟，SQLite 来自隔离 preload。预先占用 startup maintenance latch、mock embedding 注册并监测 fetch / subagent runner，避免无关后台任务；未启动 SDK AgentSession、TUI 或 Web。

实际对照序列：

1. 初始化 A factory，给 A 写入真实后台 pending drop、有效 TTL 和 deferred 信号，flush-grade 为 false。
2. 初始化 B factory，未复制启动循环；A 的 flush-grade 变为 true，B 自身为 false，A 的队列仍留在 DB。结合原 context-handler 对照，影响的是 A 下次 pass 的物化时机，不是内容进入 B。
3. 调用 A 注册的真实 `session_shutdown` handlers；A 的临时强制信号被清除，DB 队列仍存在。
4. 同进程重新调用 factory；尽管 maintenance latch 已占用，A 仍恢复强制信号。

生产定位：`index.ts:startPiMagicContextRuntime` 的 pending-ops 枚举位于 process-once maintenance 分支之外；`context-handler.ts:clearContextHandlerSession` 清理临时信号，并删除 `firstContextPassSeenBySession` 的当前 Session 条目；`index.ts` 的 shutdown handler 按当前 Session ID 调用它。新测试与原 2 个 context 对照互补，不能把两者写成完整多 SDK Session 的联合运行验收。

## 方案判断（未获实现授权）

需要分开两个维度：**恢复哪个 Session** 与 **恢复哪些来源的操作**。本轮建议先只修前者。

- 首选：从 factory 的全库置位移到已有、拿到当前 Session 身份的生命周期入口，仅恢复该 Session。优先评估现有 `session_start` 中 clone 导入之后的接线；保留 compaction 开关、harness 过滤、手动 wrapup 的 flush-grade 和 deferred Pi marker 语义。不新增 schema、配置面板或进程协调层。
- 这仍意味着被重新打开的 A 可以应用自己的后台队列；它不是“只恢复手动 wrapup”。`pending_ops` 目前只有 Session/tag/operation/time/harness，没有稳定的手动/后台来源字段，不能把推断当作可靠意图。
- `context-handler` 首次 pass 可作为另一候选，但不能简单认定首次 pass 时的全部 pending ops 都来自旧 runtime：factory 与首个 context 之间可能新产生后台操作。应先解决接线时序，而非再造 first-pass Set。
- 不选“每进程只恢复一次”：已证实真实 shutdown handler 清信号、随后同进程 factory 重建仍需恢复；它不是实际 SDK reload 验收。把恢复放进 process-once latch 会遗漏这种重建路径。
- 不选删除恢复，也不选现在增加手动意图 schema；前者破坏已确认需求，后者扩大共享存储与迁移范围。

实现前的最小验收要求：A/B 互不置位；冷启动及同进程 reopen/reload 保住 A 自身队列；手动 wrapup 无需重启仍立即生效；正常活跃 A 的后台 deferred 保持；compaction disabled、harness、clone 的当前 Session 身份不退化。既有 characterization 用例应随获批策略更新，不能把全量置位永久冻结成需求。

优先级仍为 P2：真实 factory 的跨 Session 置位和模拟 shutdown/re-init 后的恢复必要性已证实；实际 SDK reload、缓存计费与完整 Web 生命周期未验证。没有 P0/P1 现役事故证据，本轮不调查或归因另一个 Session 正在负责的崩溃。

## 验证

从 `packages/pi-plugin`，用 `env -i` 白名单 + 临时 HOME/USERPROFILE/APPDATA/AgentDir/SessionDir/XDG_CONFIG_HOME 运行；包 preload 使用临时 DB，没有凭据/真实消息。

```sh
bun test src/startup-rehydration-context.test.ts src/startup-rehydration-signals.test.ts src/context-handler.test.ts src/commands/ctx-wrapup-signals.test.ts src/index-in-process-latch.test.ts --test-name-pattern 'startup rehydration|low-pressure pass after startup rehydration|/ctx-wrapup signal contract|characterizes broad rehydration' --timeout 15000
```

2026-09-15 复跑：Bun `1.3.14`，9 pass / 0 fail / 112 filtered / 53 assertions。新增 factory 用例之前单独筛选为 1 pass / 12 filtered / 12 assertions。不是全量 suite 通过。`index-in-process-latch.test.ts` Biome 以既有 CRLF 行尾检查通过。未运行会生成构建输出的 package typecheck、构建、安装、现役 reload 或真实 Provider。

独立复核：首次 detached reviewer 超时，结果为 PARTIAL，不算通过；随后约束为新增用例与 factory/shutdown/清理接线的只读 consultation 为 **PASS（窄范围静态复核）**，未发现实质阻塞。核对了真实 factory 调用、B 置 A 信号 → shutdown 清信号 → re-init 恢复的完整断言链，以及 `clearContextHandlerSession` 的实际清理接线；同时纠正本文原先写错的函数名。reviewer 未运行命令，不独立认证上述测试数，也未批准生产收窄方案或证明完整 SDK/TUI/缓存费用。
