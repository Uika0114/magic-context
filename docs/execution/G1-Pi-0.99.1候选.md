# G1 MC：0.44.3 与 Pi 0.99.1 私有候选

> 历史 `0.99.1` 执行与结果参照，原授权已暂停。新目标见 [1.0.0 execution](G1-Pi-1.0.0候选.md)；新文档不恢复实施，以下旧 PASS / 命令不自动适用于新目标。

交付 `@uika0114/pi-magic-context@0.44.3-uika.1`，保留共享核心单一构建来源；本轮不接 Hermes、现役知识库或真实 Historian。总计划：`C:\Users\admin\.pi\agent\docs\tasks\Pi生态升级-G1执行计划.md`；依赖 C1，reviewer PASS 前不改实现。

输入：固定官方 `8aa0c7bf0c6c831f9e9719e1e224a2bd0034a72f`，私有 `fc3da3f8b181e5b62290c475ec0edeb9d6b6da05`。详细证据：[G0 覆盖](../research/2026-09-30-Record-pi-0.44.3-G0-patch-coverage.md)、仓根 PATCH/FORK。原 develop 未提交文档原样保留；Run/worktrees/mc 的 detached 候选承接正式源码和逐项必要增量，不把整个旧文件覆盖新上游。

## 实现序列

1. reviewer PASS 后获取固定官方对象，核 HEAD/版本、完整读受影响源码/tests、Pi/plugin manifests/锁/构建脚本；Bun workspace 内仅触碰必要 Pi adapter 与共享核心。
2. MC-01：Pi 私有名称/private/repository/精确 host peers/dev，Windows clean 脚本及 chunks 清理回归，不能改成全 dist 误删。更新 bun.lock 和 README/PATCH/Unreleased；保留 FORK 的无版本目的边界。
3. MC-02：复用上游直接 CLI/bin/realpath 机制，仅补嵌入宿主定位（目标不导出 package.json），必须使用实际宿主 SDK/CLI；保持 OMP 和无 shell spawn，不用本机路径、不造通用 launcher。
4. MC-03：terminal error/aborted/length 优先于空文本；保留上游 tool-only Dreamer 合法成功与 protocol-output 的现有路径。
5. MC-04：boot/runtime 项目配置都向手动 wrapup 每 chunk 传 twoPass，尊重 false/true，不强制两遍、不另造 Historian。
6. MC-05：显式 wrapup 下次消息 flush-grade，无 marker pending ops 在重建后恢复信号；原生 marker 采用上游实现。保留现有 harness 范围恢复，不实施未确认 R1 收窄，不开所有 Session 或重放模型，不新增 schema。
7. MC-06：调度与 runner 统一持久失败冷却，临时门禁不消耗恢复意图，实际调用 runner（含同步 throw）才消费；保持显式 wrapup bypass、fallback 和成功清除。
8. MC-07/08：迁移有界分词及脱敏重复扫描优化，保留全部文本、surrogate pair、敏感识别与正常标量。属于共享核心，必须跑共享用例；不扩新 Provider 文案名单。
9. MC-09 token usage 采用上游，不重搬本地业务实现，前移/保留形状与多轮回归。既有维护 EventBus/ledger 协作前移，只有无控制/暂停/已接受工作终态的行为，不吸收 Web 未交付完整协议或密钥配置。
10. 核验目标公开 sessionManager/Extension hook 契约；原生 marker/分支接线不得用内部 import、类型断言掩盖新边界。能复用上游公开机制就不新增实现。

## 依赖、验证与构建

- 按 Bun 锁工作流安装，始终 `bun install --frozen-lockfile --ignore-scripts`；必要元数据更新后用同一版本 Bun 刷新锁，再 frozen 重现。别调用含未保护 install 的 test 包装脚本，改用依既有 preload 的等价直接测试。
- Pi 包与共享核心各自 bunfig/test-preload 必须设置临时 DB/XDG/HOME，不继承现役 .cortexkit/认证，不下载 embedding 模型或连真实 OpenCode/OMP/subc 服务。
- Pi 定向组（前移后适配新布局）：`bun test src/subagent-runner.test.ts src/commands/ctx-wrapup.test.ts src/commands/ctx-wrapup-signals.test.ts src/startup-rehydration-signals.test.ts src/startup-rehydration-context.test.ts src/index-in-process-latch.test.ts src/pi-historian-runner.test.ts src/context-handler.test.ts`，加 todo/maintenance 相关组与完整 Pi 非 E2E 测试。
- 共享组：storage-ops、estimate-tokens、redaction、subagent-token-capture，以及受影响 pending ops/maintenance 测试。运行完整共享非 E2E 集需先确认 preload/network; 不能累加重复组的数量。
- 分别在 packages/pi-plugin / packages/plugin 运行其 typecheck/lint（注意 retina-local-fs 生成）；不启动 root test:e2e/rust-e2e/docker 或 dashboard。所有检查的真实命令/退出保存 Run。
- 包构建从干净候选提交的 archive；显式运行已审 pi-plugin build 与为共享核心导出所需的既有构建，不自动执行整个 root 发布/平台工作。保留 Pi/Hermes 将来的同一源码核心指纹；此处不声称 Hermes 已兼容。
- 用 `npm pack --ignore-scripts --pack-destination <Run/artifacts/mc>` 检查/实际打包 Pi Package，确认 index/subagent-entry/calibration/chunks/exports 与外部 native 依赖、无测试状态或本机资料。运行包入口无 Runtime load probe 与生产 dependency audit，记录 native/platform/生命周期限制。

## 必须验证的边界

嵌入式 SDK 来源正确（package.json 不导出）、诊断错误优先级；手动单遍/两遍/各 chunk；低压力下一消息物化、marker/无 marker 分别恢复、两 factory/re-init/跨 harness；冷却在普通/紧急/重建路径一致、lease/initial-wrapup/无历史/sync throw；tokenizer 短/长/特殊 token/surrogate、脱敏正反/嵌套/长文本；Pi/OpenCode usage 形状；维护默认无控制不阻挡、暂停/已接受/终态。

完成条件：必要检查/正反例通过，私有实际制品、clean commit、lock/共享核心/SDK 身份可核，未处置风险不藏在 skip 或断言放宽中。真实装载/缓存费用/旧数据迁移/OMP/Hermes/模型质量与所有现役影响保留为 G2/H/G3。

当前：**M1的0.99.1／C1.2 G1工作包闭合，PASS-M1-ARTIFACT-LOCAL**。干净候选提交 `97d7a9e46619281689fe4e2c61c1a6790e12c06c`；archive Pi1487／0／3、共享受影响112／0、四workspace类型检查、完整canonical-LF lint及构建通过（raw CRLF红回执保留）。真实 `0.44.3-uika.1` 包24文件／SHA `47714756571bf749fd9ba224f1a4b58ef5a6c5105a8e5783ed669d10db6a969b`，正常双树MC24／SDK2973与八SDK单副本通过，生产audit各0、12 bundle源包advisory0。用户2026-10-02要求暂停；1.0.0未采纳／未适配，整体G1仍未完成、现役未动。下面保留历史批次证据，其限制和重复数量不累加为阶段证明。

## MC-05 / MC-06 本轮实施进度

以下为局部进度，不累加重复测试组、不作为完整 MC 或制品准入。全部证据在本轮 Run，未读取真实 Session／数据库或调用真实 Provider。

- **MC-05 已迁移并取得 PASS-MC05-LOCAL**：无 marker pending ops Session ID 恢复仅设已有信号，由对应 Session 下一 context pass 消费；不遍历执行会话、不新增 schema。共享存储 11 项、Pi 接线／发布组 36 项通过。六份输入已重算指纹确认无漂移；证据与边界在 [恢复／冷却局部审查与分类纠正](../research/2026-10-01-Record-G1-MC恢复冷却局部审查与分类纠正.md)。
- **MC-06a 分类契约／类型阻断已纠正并取得 PASS-MC06a-CORRECTION-LOCAL**：自动路径的持久退避及显式 wrapup bypass 保持。初次 PASS 的错误枚举判断不采纳；已删除虚构 reason 比较，恢复旧补丁的 normalized error-text marker 排除，真实 mock 改为 `model_failed` 加 marker。八项分类控制和实际 fallback driver 的红绿、TS2367 失败及新检查回执原样留存。纠正后九文件 111 pass / 0 fail / 479 assertions，开发基线包级 typecheck 及四文件 Biome 通过；不是目标 `.99.1` 验证。完整回执、当前 SHA 与反例见上面的专项 Record。
- **MC-06b 恢复机会已迁移并取得 PASS-MC06b-LOCAL**：在已有 Session scope 记录 first historian-enabled admission 的恢复意图；in-flight、wrapup、缺 usage／历史、lease、abort 或持久冷却时保留。拿到 lease 后再读当前失败状态，已恢复则只解除意图，仍冷却则保留；只有实际调用 runner（含同步 throw）时才消费／通知。读取失败保留意图并通过既有 finally 释放 lease，Session 清理只删内存。没有新 scheduler、配置或 schema，普通 headless 门禁和显式 wrapup bypass 未改变。源码／门禁测试指纹未因 MC-06a 分类纠正漂移。
  - `mc-recovery-gates-red-3` 保留未修复基线：2 pass / 10 fail（九项行为反例、一项内存清理断言），两项健康控制通过。新测试执行实际两个生产 AST 函数，常规压力 trigger 为 false，不复制恢复算法。
  - `mc-recovery-gates-green-4`：103 pass / 0 fail / 0 skip / 485 assertions，覆盖八文件，包括 17 项恢复门禁／异常测试、现有 runner、启动恢复、发布、手动 two-pass；与 50／36／30 组重叠，不相加。`biome-crlf-3`／`biome-lf-4` 检查通过；当前源码／测试 SHA 及实际 diff 在 `mc-recovery-gates-snapshot-1`。
  - 初次 green-1 的源文件闭合符错误，以及 green-3 的 VM Error realm 夹具和格式失败均原样留存。修复闭合符并给 VM 提供实际 fake callback 所用的 Error constructor，保留精确异常文案断言；未修改产品 catch 或放宽断言。

## 维护底层／recomp 局部准入已完成，整体接线中

- 从固定私有输入前移 process-local ALS ledger 和 Pi API facade；共享 ledger 的 789 个非 trivia token 与 `fc3da3f8` 完全一致。未引入新 timer、schema、配置或 Web 维护控制器。
- facade 不覆盖 loader 的方法，`on` 使用保留公开调用签名的 Proxy 转发；回调 receiver、参数、同步结果／同步异常及注册返回的 unsubscribe 直接保留。返回异步值时，普通 Promise 包装保留 settlement 值／错误及等待语义，并计数至完成；不保证 Promise 对象身份、subclass、thenable 身份或自定义字段。RPC `session_start` 后才响应，shutdown 后仅保留 scalar 终态／已有工作计数。
- `mc-maintenance-core-green-2`：12 pass / 0 fail / 31 assertions；`mc-maintenance-api-green-2`：11 pass / 0 fail / 64 assertions。包括已接受工作继续／迟到根拒绝、失败释放、owner lease／seal、shutdown、unsubscribe 及重建 ledger。两份 Biome 回执退出 0，但有 9 项测试和 1 项旧 ledger 的 non-null 警告，不称零告警。
- `mc-maintenance-target-types-1`：两份底层源文件及只编译、不执行的 public-contract witness 对 C1 `.2` 公开 `.d.ts` 的 strict/noEmit 窄检查通过，使用 skipLibCheck；这不是 MC 完整目标 SDK 图或 Runtime 验证。首次底层 PARTIAL 原样保留；收窄 Promise 契约后的独立窄复审取得 `PASS-MC09-FOUNDATION-NARROW-LOCAL`。当前六份输入已从冻结 snapshot 读取期望并重算，无漂移；回执和限定范围已冻结于 [维护底层与 Recomp 局部审查](../research/2026-10-01-Record-G1-MC维护底层与Recomp局部审查.md)。
- `snapshot-1` 的 printer 等价断言失败原样保留；TypeScript printer 保留布局差异，后续改为实际 789-token 双向相同比较，没有改变产品语义或改写失败退出状态。
- 整体生产接线尚未完成。已完整核对 recomp、embedding、message-index、dream-timer 与 Pi dreamer 的当前实现及私有接线位置；新版 trailing debounce、bounded reconciliation、owner-aware timer 与现有错误处理必须保留，不整块搬旧文件。
- 首个 detached recomp 接线已迁移。暂停时在 controller／provider／状态写入前拒绝新根，已接受工作的计数保留到 provider 清理和最终状态通知之后，旧 abort／Session drain 语义不改。产品文件与固定私有输入的 LF-normalized 完整文本一致；源码／测试 SHA 与实际 diff 见 `mc-maintenance-recomp-snapshot-2`。
  - `mc-maintenance-recomp-red-2`：旧未接线实现 3 pass / 2 fail；两项反例分别证明新根未拒绝、detached 工作未记 busy。`green-1`：三文件组合 28 pass / 0 fail / 116 assertions，包含 23 项底层用例，不重复相加。
  - `mc-maintenance-recomp-biome-crlf-3` 与 `mc-maintenance-baseline-typecheck-2` 通过；保留原 CRLF，不整体重排文件。原失败全部诚实保留。recomp 已取得 `PASS-MC09-RECOMP-LOCAL`，回执见上面的专项 Record；不代替底层或完整维护接线准入。

## 本轮 embedding、索引、启动与定时任务局部准入已完成

四项分别取得 LOCAL advisory PASS，九份输入已从实际 snapshot 重算确认无漂移；冻结回执及源码范围见 [四组维护接线局部审查](../research/2026-10-01-Record-G1-MC四组维护接线局部审查.md)。不是完整维护、目标 SDK 图或制品通过。

- **手动／自动 embedding 已接线，PASS-MC09-EMBEDDING-LOCAL**：手动入口在 controller／provider／状态写入前由 ledger admission 拒绝 paused root；其原 body 被完整移入 accepted helper，LF-normalized AST body 与正式 `0.44.3` 完全相同。自动入口在 project identity／latch 前 guard，计数覆盖 deferred config、writer、drain 和清理。既有 memory-disabled 的 silent history embedding、off provider、结果分类／进度均保留。三个真反例由 `mc-maintenance-embedding-red-1` 的 9 pass / 3 fail 转为 green；`green-2` 12 embedding＋11 facade＋5 recomp = 28 pass / 0 fail / 120 assertions。`biome-3` 与开发基线 `typecheck-3` 通过；SHA／实际 diff 在 `mc-maintenance-embedding-snapshot-1`，不累加重复组。
- **FTS 索引接线已迁移，PASS-MC09-INDEX-LOCAL**：三处 scheduler 在修改队列／clear state 前 guard；quiet/debounce 的已接受工作从排队即计数，覆盖 session lock、bounded pages、错误处理及最终 latch 清理。新 finish map 仅释放尚未执行的 debounce reservation；已开始 writer 的 token 由其实际 finally 释放。replacement／Session 清理／test reset 的 timer 取消同步配对释放，没有取消已接受 writer。两份底层 session-lock／bounded-reconciliation body 与正式输入 LF-normalized 相同。四个真反例 `red-1` 14 pass / 4 fail；`mc-maintenance-index-green-2` 18 index＋12 ledger = 30 pass / 0 fail / 99 assertions，保留原 201-row、paging/yield、version/hash/dedup 和错误恢复控制。`biome-2` 与开发基线 `typecheck-4` 通过；指纹在 `mc-maintenance-index-snapshot-1`。
- **Factory facade／两个启动后台任务已接线，PASS-MC09-STARTUP-LOCAL**：两个 child no-op guard 后、首个 lifecycle 注册前安装 facade；既有 full runtime／fail-closed 继续使用该变量。启动暂停 guard 先于 process claim，quiet timer 接受时即占用 `startup_maintenance`，一直覆盖 v22 backfill 或完整 session-project/activity 后处理；失败诊断和 completion 释放保留。六项 AST／VM 测试使用 synthetic disabled config 和 fake metadata/gates，不调用真实 factory DB boot、SDK list 或 Session。`mc-maintenance-startup-red-1` 两个 child controls 通过、四反例失败；`green-3` 6 startup＋4 rehydration＋11 facade = 21 pass / 0 fail / 105 assertions。本轮 `green-4` 独立另一组合 6 startup＋11 facade＋5 recomp = 22 pass / 0 fail / 103 assertions，不表示新增测试。`biome-4` 分别检查旧 CRLF source／新 LF test，开发基线 `typecheck-5` 通过；最终 SHA／范围在 `snapshot-3`，不冒称完整 Runtime boot。
- **共享 dream timer 的 tick／project 接线已迁移**：新根在 DB open 或 registration/provider sampling 前拒绝；已接受 tick 计数覆盖分阶段隔离、outcome 落盘和 optimizer，project 计数覆盖原始完整 body 与 sweep。原 project body 经 AST 比较与正式输入 LF-normalized 完全相同。原 interval、quiet jitter、owner-aware cleanup、schema-fence、Rust cleanup、stage containment 保留。future timer queue 在实际 tick／project 执行前尚未 admission，不声称未来计时器已经记 busy。
  - **PASS-MC09-TIMER-LOCAL**。`mc-maintenance-timer-red-2`：2 pass / 4 fail / 25 assertions，两个原错误／诊断控制通过。先以只读 probe 断言 work kind 后才测试 busy seal，避免未修复基线 idle sticky seal；此前 `red-1` 直接 seal 的夹具缺点及其退出保留，不作为隔离正确性的证据。`green-2`：6 新接线＋20 legacy＋12 ledger = 38 pass / 0 fail / 131 assertions。`biome-2` 保留 CRLF／LF，开发基线 `typecheck-6` 通过；三个输入／actual diff 和 body 等价证明在 `mc-maintenance-timer-snapshot-1`。
  - 未修改 timer 产品逻辑前，官方组在 Windows 得到 19 pass / 1 fail，失败仅在 schema-fence fixture 的 EBUSY 清理。改用既有 test-owned temp-dir 的 best-effort cleanup 后 20 项原测试及 61 个断言全保留并通过，不声称 DB handle 已正确关闭。失败的显式 close 尝试已撤回，原退出状态未改写。
- 所有失败和格式回执保留；新测试不调用外网或 embedding 下载，实际 mock DB 仅临时／内存，各组重复用例不相加。**本轮撤销 startup 反证隔离的怀疑**：原 red-1 日志证明它在只读 probe 断言处失败，未走到 seal；test 早已 probe-first。核对后没有改产品／测试，不能与 timer 旧 red-1 的实际夹具问题混淆。原通知的推测不是事实；更正与四份局部回执一并冻结。

## Pi Dreamer 接线已迁移，PASS-MC09-DREAMER-LOCAL

- 新 registration、manual 和 prompt roots 由既有 ledger admission 拒绝暂停；startup scope 包含 late cancelled cleanup，manual／prompt scope 覆盖原调度或结果通知／controller 清理。不改变 fallback、输出预算、owner handoff 或 normal cancellation。三个源码／测试指纹、原 body/options AST leaf-token 等价证明和实际测试夹具 diff 已冻结于 [Dreamer 维护接线验证](../research/2026-10-01-Record-G1-MCDreamer维护接线验证.md)。
- `mc-maintenance-dreamer-red-1`：2 pass / 6 fail；`green-5`：42 legacy＋8 新接线＋11 facade＋5 recomp = **66 pass / 0 fail / 234 assertions**。三个文件检查及开发基线 `typecheck-9` 通过，不称目标 C1 图通过。`sa_749363ed-5911-4cbe-919b-705ea9b0adce` 回传局部 PASS；回执原文在 Run/reviews/mc09-dreamer-local.json，`mc-maintenance-dreamer-review-identity-1` 重算三个输入 SHA 无漂移。新冻结 [局部审查记录](../research/2026-10-01-Record-G1-MCDreamer维护接线局部审查.md) 不回写旧待回传时间点。
- 原 full green-3 的 EBUSY 清理和 `ps -o` 假阳性已保留。使用既有 test-owned best-effort cleanup，不删除 accounting 断言，也不声称 DB 已关闭；child 测试先验存活、再以 Windows signal-0 验证退出，POSIX ps 增加存活正例，finally 释放测试自己的进程。POSIX 分支未在本机执行。验证器／格式的原失败不改写。

## Historian／发布后 Embedding 已迁移，PASS-local

- 薄公开 wrapper 通过既有 `historian` ledger scope 等待原 accepted body；发布后的 detached `historian_embedding` 独立计数到 registration／facts／chunks 完成，父工作已结束也不提前释放。没有新增 timer／abort／配置，upstream publish gate 和三条原诊断保留。
- 六项真实反例由旧输入的 2 pass / 6 fail 转为 green；当前组合 `mc-maintenance-historian-green-4` **82 pass / 0 fail / 325 assertions**，原 44 runner 控制仍覆盖 quota／fallback／发布／two-pass。CRLF source、LF test 检查及开发基线 `typecheck-11` 通过。snapshot-2 证明 child body 原样保留，除 scoped child statement 外整个 accepted body 与冻结前置一致。
- 两份当前指纹及层级边界在 [Historian 维护接线验证](../research/2026-10-01-Record-G1-MCHistorian维护接线验证.md)；局部 reviewer `sa_b5b776a9-eae1-4951-b9f9-9c56a18443e6` 已返回 PASS-local。原回传／证据边界及父方 full-green 回执复核冻结于 [局部审查记录](../research/2026-10-01-Record-G1-MCHistorian维护接线局部审查.md)。`review-identity-1` 两份输入无漂移；新 root VM 不执行嵌套 publication callback，不夸大为新 DB 发布验收。
- 旧 `upgrade_reminder` 对应的 Pi 入口已由固定上游 `6b1a9a55` 随 `/ctx-session-upgrade` 删除，不是 ctx_reduce Channel 1／2。没有当前入口需要搬维护 scope，不擅自恢复已删除命令／迁移流程；只读差异证据在上述 Record，公开行为差异留整体 MC 准入核对，不宣称用户另作删除裁决。

## MC-01 / 目标 SDK 前置准备

- 已采用 Pi private name／`0.44.3-uika.1`／repository 与两个 exact host peers、八个直接开发 SDK pins。旧四个兼容 alias 和 TypeBox optional peer／bundle 契约保留，12 个非 SDK pins 未升级。metadata 四项＋原 TypeBox 两项通过，源码／选择性清理器 reviewer 已 **PASS-local**；六输入复核无漂移。锁、完整目标图和构建不属该结论，详见 [MC-01 验证记录](../research/2026-10-01-Record-G1-MC01元数据清理与目标锁验证.md)。
- Windows cleaner 已从 `fc3da3f8` 原样前移到候选 `packages/pi-plugin/scripts/clean-dist.mjs`，当前与固定私有输入的 SHA 完全相同：`df7b4e55bc2f59d632ad42fc3961cef02d6e082e975fc908e6e1cb1252e21146`。普通 prebuild 只删三固定入口／顶层 hyphenated JS（包含新版 transformers outputs）；非目标 JS、maps、assets 和普通目录保留，只有显式 --all 才全清 dist。依据 import.meta 定位，不依赖调用 cwd；无新配置或清理抽象。
- `mc-clean-dist-tests-2` 四项 Node fixture 回归通过，覆盖 absent／idempotent、选择性删／保留、新 transformers／chunk、foreign cwd 安全与显式 all；未清理真实候选 dist。两份 `biome-*-2` 无写入通过。`reference-2` 复核与原私有 helper 字节一致；首次缺 EOF newline 的格式／reference 失败保留，只修了末尾 newline 和新测试换行。**build／clean 已按原机制接线，但完整新图检查／构建尚未运行，不能称 MC-01 已完成。**

- 八 direct pins 的混合 `.99.2` 失败锁和机械 worker 的零执行检查点均保留。父方机制 fixture 后，补修计划 **PASS-plan-local**：八个 root version-scoped overrides，仅针对 `.99.1` 声明；不覆盖旧 aliases。Bun floor／既有 guard 和文档同步为 1.4.2（lock v3）。产品锁 SHA `67f8ef6b05523d99ff4f9cb1fb5b9833ad48ab04159a41bf0f017b7145f088b9`，所有1548路径 tuple／workspaces／规则与完整 fixture 一致，frozen 重跑不变；只移除六个唯一 `.99.2` SDK，20个旧SDK条目保留。16项源码契约通过、相关格式／guard检查通过，锁局部实现审查已 **PASS-local**，五输入复核无漂移。
- 新空依赖源码目录按固定锁真实冷安装，八主 SDK 公开入口 `.99.1`，整仓类型检查通过。全 Pi 包初验 **1425 pass / 61 fail / 3 既有 skip**；真实红回执保持退出1，详见 [目标图／全量回归初验](../research/2026-10-01-Record-G1-MC目标图与全量回归初验.md)。当前是公开目标开发图，不是 C1.2 完整图、字节或运行证明。
- 旧开发图的定向接线组合171／96项绿仍作为局部历史证据，不累加成全量绿；跨测试计数干扰、Windows夹具、原恢复／host／golden契约等逐项定位，不删除断言或全局 reset 制造通过。

早期 SDK 回调身份／normalizeContext／golden LF 修正已取得 [局部审查 PASS](../research/2026-10-01-Record-G1-MC测试契约局部审查.md)，身份保护与完整内容断言保留；首轮与第二轮的退出1完整日志冻结于各自 Record，不回写成通过。

**公开开发图完整第四轮已实际复验：1487 pass／0 fail／3 既有辅助 skip，1490 tests／132 files／82221 assertions，退出0且未超时**。第三轮实测1469／18／3，不按定向数量推算；SQLite自有目录、冷却fixture与自有任务drain、resolver fake cache、Windows HOME、replay LF及真实PID控制逐项修正。factory tests仅用已有quiet test seam并等待实际reservations结算，不reset/discard计数或改产品120秒等待。五文件检查和typecheck-7通过。两组夹具局部审查均已PASS，回执／13输入指纹冻结于 [夹具隔离局部审查](../research/2026-10-01-Record-G1-MC夹具隔离局部审查.md)；旧待回传时间点不回写。

**固定C1受控源码胶囊复验已跑完**：八SDK2973文件在测试后与新解包真实tar逐项相同，当前八单副本／13旧实体保留，2720候选源文件不变。完整Pi1487／0／3、整仓类型检查及共享九文件112／0通过。非SDK93583条目仅在替换前后比较；Bun锁／二进制安装元数据仍是公开底座，不能冒称正常私有装配。原方法PARTIAL及二次中止保留，最终两项纠正已获局部PASS，详见 [最终SDK局部审查](../research/2026-10-01-Record-G1-MC固定C1最终SDK局部审查.md)。

完整Pi／共享原始lint首先因nested Bun PATH落到1.3而未执行；修正命令子环境后原始检查198／1079 errors，与固定官方同对象基线相同，全部format。官方／候选的完整LF验证副本各自均0 errors，不改原源码／规则／完整文件集合，UTF8 round-trip和逐文件SHA证明CRLF-only。原始红回执保持不变，**方法局部复审已PASS-MC-LF-LINT-LOCAL**；不宣传为原始制品直接通过或跨环境保证。详见 [行尾基线对照](../research/2026-10-01-Record-G1-MC源码Lint行尾基线对照.md) 及本轮 Archive 记录。

候选FORK目的页原文前移、PATCH净差异／README／Unreleased已补齐；源码C1冻结后仅三份既有文档与两份新文档变化，没有并入原develop。受控C1 `mc-c1-build-preflight-1` 完整Pi build入口及nested Bun1.4.2下 `typecheck-2` 四workspace通过。只在胶囊生成entry/chunks/transformers，未启动宿主或下载模型；不是clean commit archive产物。

最终准入回执已冻结于 [MC制品准入审查](../research/2026-10-02-Record-G1-MC制品准入审查.md)，该0.99.1工作包完成。正常安装未运行scripts、packed import未调用factory／Runtime；不扩大为G2／Hermes／1.0.0通过。用户已暂停整体G1，现场／未提交改动／精确制品身份冻结在 `C:\Users\admin\.pi\agent\docs\record\M-冻结-Pi生态升级-G1暂停基线-2026-10-02.md`；不继续适配、重建或装载，原develop及现役未动。