# G1 MC：Historian 与发布后 Embedding 维护接线验证

2026-10-01 的本地实现／验证时间点。局部 reviewer 已派发，回执待回传；本文写完冻结，不将开发基线检查外推为目标 SDK、完整 MC、Artifact 或 G1 通过。

## 输入与最小改动

- Run：`C:\Users\admin\.pi\agent-lab\runs\pi-ecosystem-g1-20260930-160107`；候选 `worktrees/mc` 基于正式 `0.44.3` / `8aa0c7bf0c6c831f9e9719e1e224a2bd0034a72f`。原仓实现、现役、真实 Session／DB／Provider 不动。
- 本次维护接线前的 runner 输入已独立冻结于 Run/fixtures/mc-historian-before-maintenance.ts，SHA-256 `3b25816d6de186c2e3c73091ff4dbc09a18f9db8f39eec9ad7da6c8348aa9856`，包含先前已审的 MC-06 分类／冷却增量。
- 生产差异限导入既有 ledger、公开 `runPiHistorian` 的 `historian` scope、原体移入 accepted helper、发布后 detached embedding 的独立 `historian_embedding` scope 与外层诊断。公开返回仍为 Promise<void>；不承诺对象身份。旧 raw provider、quota／fallback、two-pass、发布／信号、telemetry 和正常 abort 逻辑未重写。
- `helpers/snapshot-mc-historian-maintenance.cjs` / `logs/mc-maintenance-historian-snapshot-2.{json,log}`：新旧 embedding arrow body 的非 trivia AST leaf tokens 完全一致；只将新 scoped child statement 替回原 statement 后，accepted body 的所有 tokens 与冻结输入完全一致。Git diff 还显示此前 MC-06 增量，不能把它们误作本次新增。
- 本次 source SHA：`37606cb077a6961e5230616e91c384990e0545f51bc0c0db111d0f7550b0ba40`；新增 test SHA：`cd881879c818bbe327e567fb77d4ac2d4bc1e20b052ffbfec51a07b4ee37b322`。源码位置：public 520–522、accepted 524–1787、embedding statement 1655–1695。

## 正反例与检查

- 新 `historian-maintenance-wiring.test.ts` 执行实际生产函数／void statement 的 AST，不复制维护算法。八用例中六反例、两健康控制；真实公共 ledger，无 reset。busy 测试先 probe，再 seal；finally 解 gates、等待 settlement／idle 并 resume，避免 idle sticky seal 污染。
- `mc-maintenance-historian-red-1`：接线前 2 pass / 6 fail / 22 assertions，控制通过。`green-3`：当前八用例 8 pass / 0 fail / 47 assertions。
- 最终 `mc-maintenance-historian-green-4`：六文件组合 **82 pass / 0 fail / 325 assertions**，包含八接线、44 个原 runner、六持久冷却、八真实 error-marker 分类、11 facade、五 recomp 用例，不与此前组相加。原 runner 控制继续覆盖 quota、fallback、abort、真实 mock 发布／信号、memory gate 和 two-pass。
- `mc-maintenance-historian-biome-source-1`（CRLF source）、`mc-maintenance-historian-biome-test-2`（LF test）退出 0，无写入；测试先前 useTemplate info 已定向修正。`mc-maintenance-baseline-typecheck-11` 退出 0；它使用上游冻结开发树，不是 C1 `.2` 完整目标图。
- 红测、首次 snapshot 的 TypeScript 根解析失败和原退出状态全部保留。snapshot-2 只改为从实际 pi-plugin 包解析已有 TypeScript，没有补装依赖或改源数据。

## 具体覆盖与边界

- paused root 在持久 state／in-progress／raw provider 副作用前拒绝；已接受 historian 保持计数到等待错误通知及进度 reset／telemetry 完成。维护 pause 本身不 abort 已接受工作。
- 发布后 embedding 独立计数，父 historian 返回后仍 busy；registration、facts、chunks 与三个原诊断 catch 均包含在 scope 内。上游 `newCompartments.length > 0` gate 保留，不搬旧版本更窄的 memory gate。
- 新 root VM 的 fake raw scope不执行嵌套 publication callback，只证明 root admission／settlement／finally；不冒称它验证实际 DB 发布。既有 44 runner 用例的 mock 发布是另一层证据。未启动真实 Pi／CLI，未调用 Provider 或模型下载，不证明真实 reload、终止时 DB 正确关闭或 Promise identity。

## 旧 reminder 接线的来源差异

只读源码复核发现：固定上游已在 `6b1a9a55501bfa59366b19ee262a86181adfeb14` 删除 Pi 的 `/ctx-session-upgrade` 与 `maybeSendUpgradeReminder` 入口（正式输入 `8aa0c7bf` 的 Pi 源码无该引用）。旧私有 `fc3da3f8` 的 `upgrade_reminder` scope因此没有可前移的当前任务入口；它不是 ctx_reduce 的 Channel 1／2 reminder。上游保留 legacy detection、原 DB rows 和普通 recomp 路径。这里只记录调查事实，不宣称用户新批准删除旧能力，也不为添加维护计数恢复整套已退役命令／迁移流程；该公开行为差异随 MC 整体准入交接。

## 下一门禁

reviewer `sa_b5b776a9-eae1-4951-b9f9-9c56a18443e6` 仅审查本次 root／child scope 和指定证据，待回传后另存局部回执，不回写本文。继续私有 metadata／跨平台清理、固定目标 SDK 图、完整非 E2E 回归及真实制品；当前 MC 未提交或打包。