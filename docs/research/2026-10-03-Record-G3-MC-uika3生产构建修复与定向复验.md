# Record: MC 0.44.3-uika.3 生产构建修复与定向复验

2026-10-03。**结论：`0.44.3-uika.3` 定向复验通过，G3 数据门禁的制品阻塞解除。** 本记录冻结本次构建身份、根因与复验证据。

## 背景

G2 冒烟（2026-10-03，回执见治理仓 `record/M-验收-Pi生态升级-1.0.0-G2轻量冒烟-2026-10-03.md`）发现 `0.44.3-uika.2` 制品为 TEST-BACKSTOP 构建：dist 中 `getMagicContextStorageResolution()` 的测试护栏被编译为 `if (true)`，生产存储分支（`MAGIC_CONTEXT_STORAGE_DIR`／XDG）全部不可达，每进程使用一次性 `mc-test-db-backstop-*` 库。用户裁决分支 A（重构建），由本工作线执行。

## 根因

- 源码（e105fd6，`packages/plugin/src/shared/data-path.ts:229`）为运行时判定 `process.env.NODE_ENV === "test"`，本身正确。
- Bun 1.4.2 打包器在构建时以 shell 环境静态替换 `process.env.NODE_ENV`（最小复现：干净 shell 出 `if (false)`，`NODE_ENV=test` shell 出 `if (true)`）。
- uika.2 构建发生在 `NODE_ENV=test` 泄入的 shell，护栏恒真。G1 archive 测试本就期望测试存储，故未暴露。

## 构建身份

- 分支 `pi-1.0.0-uika.3-prodbuild`，提交 `92964a1d`（自 e105fd6 前移；3 文件：`packages/pi-plugin/package.json` 版本、CHANGELOG 条目、`private-package-metadata.test.ts` 版本契约钉）。未合 develop、未推送。
- 构建：同冻结 Bun 1.4.2（PATH 前置，`check-bun` 通过），`env -u NODE_ENV bun run build`，从最终提交的干净树执行。
- 制品：`uika0114-pi-magic-context-0.44.3-uika.3.tgz`，24 文件，SHA-256 `3e15b46a68795fd9ee1ed41dfcee2340e79aafd3e1fb1f50ea4e8b439ab10b8c`；位于 `C:\Users\admin\.pi\agent-lab\runs\pi-ecosystem-1.0.0-g2-20261003-113231\inputs-mc-uika3\`。
- 静态核验：tar 内 dist 护栏为 `if (false) {}`；`mc-test-db-backstop`／`getTestBackstopStorageDir` 引用 0（摇树消除）；`MAGIC_CONTEXT_STORAGE_DIR` 分支可达。
- 测试：`bun test`（隔离 HOME）**1487 pass / 0 fail / 3 skip**，与 G1 基线一致。首跑 2 fail 均已归因：版本契约钉（随 bump 更新，属预期机械修正）；POSIX 风格 HOME 触发 retina 路径解析的环境伪失败（Windows 风格隔离 HOME 下通过）。

## 定向运行复验（隔离，候选 pi-web 0.9.3-uika.2 ＋ 固定 C1）

Run 根：`C:\Users\admin\.pi\agent-lab\runs\pi-ecosystem-1.0.0-g2-20261003-113231\entries\mc3-*`（fixtures `run-mc3.py`；historian 为进程内 faux 模型按真实 XML compartment 契约回复）。

1. **显式存储**（`mc3-web2`，`MAGIC_CONTEXT_STORAGE_DIR`）：DB 精确落于该目录（显式分支按原样使用，不叠加 `cortexkit/magic-context` 子路径）；原生迁移完整执行（至 v90+，全 schema）；会话出现 `compaction` 条目（source=magic-context，lastCompactedOrdinal 2）；`historian_runs` 两轮 `incremental/success`（块 1-2、3-4）；compartments 持久化 2 条；后续请求上下文 `<session-history>` 注入且原文按压缩边界移除（bloom 计数在双压缩后精确封顶 1728）。
2. **重启复用**（同入口第二进程）：同一 DB 复用，compartments 2→3，historian 增量接续；无新 backstop 目录。
3. **XDG 默认**（`mc3-xdg`，无存储 env）：DB 落于 `XDG_DATA_HOME/cortexkit/magic-context/context.db`，压缩与日志正常。
4. **日志**：`MAGIC_CONTEXT_LOG_PATH` 文件真实生成（41KB+，含完整 transform 阶段与 historian 调度日志）。
5. 无任何 `mc-test-db-backstop-*` 目录生成。

## 观察与边界（非缺陷）

- 快速连续 prompt 撞上 in-flight historian 会收到 `prompt_rejected`（HTTP 500，code 明确）——turn 未 settle 时 pi-web 的既定行为，重试即过；测试 harness 已按逐轮 settle 修正。
- historian spawn 后宿主进程被终止时，`compartment_state_lease` 遗留 5 分钟 TTL 租约，期间后续进程按"lease held by another process"跳过——设计内自愈，TTL 后恢复。
- 源码 develop 线（0.40.1-uika.7）工作树有三文件未提交改动与本任务无关，未触碰。
