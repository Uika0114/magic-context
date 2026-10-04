# G1 MC 首批迁移：嵌入宿主 CLI 与终态错误优先级

2026-10-01。范围只有 MC-02/03 和对应的 Windows 测试夹具；不是 M1、目标 SDK、制品或 G1 总通过。源码独立审查已派发，尚未取得结论。

Run：`C:\Users\admin\.pi\agent-lab\runs\pi-ecosystem-g1-20260930-160107`。候选在 `Run\worktrees\mc`，HEAD 为正式 `0.44.3` 提交 `8aa0c7bf0c6c831f9e9719e1e224a2bd0034a72f`。原 develop 的实现未动，已有未提交文档保留。

## 实际迁移

- `packages/pi-plugin/src/subagent-runner.ts`，`defaultResolvePiPackageJson()` 当前 275–305 行：使用公开 `createRequire().resolve.paths()` 的物理模块搜索路径，先宿主、后插件，按既有 Pi/OMP 身份读取 manifest；不要求宿主导出 `package.json`。保留旧 metadata-export 路径作为兼容机制。声明 bin、词法及 realpath containment、直接 Pi 启动路径与无 shell 约束保持原实现；没有新增 launcher、配置或依赖。
- 同文件 `PiSubagentRunner` 的 child close 1952 行起、1996 行终态分支：把原 `error`/`aborted`/`length` 分类移到空文本及 tool-only-success 之前。前两者 `model_failed`，后者 `truncated`，保留错误根因。正常空回答仍为 `no_assistant`，正常 tool-only Dreamer 成功保留；仅调整已有条件次序。
- `subagent-runner.test.ts` 新增 24 项：19 项终态优先级／正常空回答／工具副作用后失败，5 项声明 CLI、OMP、宿主优先与越界拒绝。原 Provider 空回答错误用例保持根因检查，期望改为 `model_failed`。

## 固定工具、原始反例与结果

- 本机 Bun `1.3.14` 不满足上游 gate。独立准备 `@oven/bun-windows-x64@1.4.2`，检查 registry SRI、实际包和二进制指纹，不替换全局 Bun。证据 `Run\logs\mc-bun-142-tool-proof.json`。
- 冻结开发安装采用 `bun install --frozen-lockfile --ignore-scripts`，969 项安装，退出 0。`bun.lock` 与 HEAD 仅 CRLF/LF 差异，语义不变；没有执行 lifecycle。记录 `mc-frozen-dev-install-1.json/.log`。
- 未修改上游 runner 的 Windows 基线：119 项，105 pass / 14 fail。失败涉及文件 symlink 权限、PATH／平台／路径夹具和 SQLite 目录释放，不把它算通过。`mc-runner-baseline-1.json/.log`。
- 新终态反例：未修复时 15 fail / 4 控制 pass，修复后 19 pass；`mc-terminal-precedence-red-1` 与 `mc-terminal-precedence-green-1`。原成功回答、空回答、tool-only、fallback 等原用例仍保留。
- Bun 对 metadata exports 的解析不同于 Node，Bun 下 Pi 用例通过不能证明 Node 嵌入路径已正确。Node 探针通过 TypeScript AST 抽取三项生产函数，未复制另一份 resolver 实现；固定实际 C1 `.2` prefix，并断言 metadata export 被拒绝。有效未修复反例 `mc-node-host-resolver-red-3` 返回 null；`green-2` 解析到实际 `0.99.1+uika.2` 及 `dist/bundle/cli.js`。只解析/检查文件，不导入或启动 CLI。之前 red-1/red-2 的工具设置失败留存，不计回归反例。
- Windows 夹具改用 native join/resolve、明确 POSIX／无 PATH 控制及真实 directory junction；非 Windows 文件 symlink 路径保留。Junction 回归不等于 Windows 特权文件 symlink 验证。
- SQLite 的三项业务断言原本成功，失败发生在立即删目录。复用既有 `shared/test-temp-dir.ts` 的注册／清理机制，不改产品 close，不删业务断言。该机制在 Windows 仍是 best-effort，测试结束后本次三项临时目录残留已确认；不声称清理零残留或产品同步关闭通过。只位于本次隔离 HOME。
- 完整 runner：`mc-runner-full-after-m1a-3`，143 pass / 0 fail / 0 skip，484 assertions，退出 0。直接 Bun 测试、既有 preload 和 30000 ms 超时，不执行含未保护 install 的包装器；所有 child 都是注入的 mock，存储位于隔离 XDG/test 根。
- 两份改动文件检查：`mc-m1a-biome-crlf-4` 退出 0，遵守当前 checkout CRLF；canonical LF/archive 检查待后续制品 Gate。默认 line-ending 检查的原失败未改写。

## 指纹与边界

`Run\reviews\mc-m1a-source-snapshot.json` 固定源码及命令回执／完整日志 hash：

- runner SHA256：`76bccc7b3635b8c1b3819cc1ce046cd25933140c99d73515bea9abae91d8bd0c`。
- test SHA256：`6e91dcf14ec93c240418ac9092b22d70fc8e5e9da2c84a47a8ff88b5b59bb515`。
- HEAD bun.lock SHA256：`692e0b5ecb5c6e8db20e9a4baf70763e3f91a7fa053ca84421c0052753d9fb51`；checkout `8a23f86e1e86decff4332690b443e8520f3c2cfa1da06d57bf9e5d95d8c77e0b`，EOL-only。

Bun mock 回归仍使用冻结的上游开发依赖，Pi dev 基线为 `0.83.0`；只有 Node resolver 探针读取已准入 C1 `.2` 的实际安装树。不能把 143 项结果写成 MC 全部已在 `0.99.1` 验证通过。目标 SDK 图、typecheck、共享核心及其余补丁、构建、实际包、运行装载都未闭合。未提交或打包 MC；未读现役数据库/Session/凭据，未调用真实 Provider、embedding 下载或服务。