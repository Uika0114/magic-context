# G1 MC 固定 C1 最终 SDK 纠正局部审查

2026-10-01 UTC。冻结 `sa_255f9a9b-3e06-46a9-bb2a-8f339bedf4c1` 的 **PASS-C1-FINAL-SDK-LOCAL**；只确认最终全SDK/tar绑定与物理副本两项纠正，不是正常安装、私有锁复现、production audit、MC制品、Runtime或G1 PASS。此前 [受控源码复验](2026-10-01-Record-G1-MC固定C1受控源码复验.md) 及两次PARTIAL时间点保持不变。

证据根 `C:\Users\admin\.pi\agent-lab\runs\pi-ecosystem-g1-20260930-160107`（Run）。SDK权威来源为已准入C1 `.2` 八tar，source `b7c264c69ed827303e8a7171b41584c55e689eed`；未提交MC候选仍来自上游 `8aa0c7bf0c6c831f9e9719e1e224a2bd0034a72f`。

- Reviewer仅读77行、绑定SHA的实际代码快照，未运行命令、访问Runtime或其他文件。归档先验SHA/SRI再全新解包；完整双向文件集、实际name/version与全部安装载荷SHA对真实tar复核在测试后执行。`.bun`所有物理SDK根按名称检查当前 `.99`唯一副本，排除 `.99.2`，保留旧SDK兼容实体。
- 源码指针：`Run/helpers/verify-mc-c1-dev.mjs` 的 `manifest.artifacts.map`、`filesIn`、逐文件SHA比较与store枚举／copies断言。它只resolve公共ESM入口，不import／spawnSDK；nonSDK不外推为测试后重扫。
- 结果：2973实际SDK文件、8个当前 `.99`单副本、13个旧版实体；`mc-c1-dev-identity-2`退出0、未超时。完整Pi1487／0／3和共享受影响112／0及typecheck的实际命令／日志SHA已从原proof重新复核无漂移。这些测试数量不因review新增覆盖。
- 原回执摘要与当前指纹检查：`Run/reviews/mc-c1-final-sdk-local.json`。快照SHA `3da36a29c08e4657e36d0de49d09eeff1ac43dc2e239a189ba112d8496433d77`；verifier SHA `c81281a07ca01c8b46ab1317c12998883fcc8510603fc05117446238bcc3dd83`；identity-2 proof SHA `ede16a255ee676e16d93f9a146b8ce7419ebae9575c5753df331bb11cfbef42f`。

结合前次已证实分区／source比较与本次两项纠正，本地受控字节验证的已知证据缺口收口；两份原PARTIAL仍保留。公开Bun锁和二进制安装元数据没有改成私有锁，不把胶囊叫正常私有安装图。

后续lint首先遇到脚本内Bun1.3 PATH门禁，`mc-c1-{pi,shared}-lint-1`退出1；只在命令子环境固定PATH后，`-lint-2`真实执行分别198／1079 errors，包含大量CRLF／格式诊断。没有自动修正或声称检查通过；将对照官方净基线／候选LF验证副本定位。仍需必要源码检查、README/PATCH/Unreleased、干净提交／archive构建／正常制品安装与生产审计。現役未动，整体G1未完成。