<!--
军团任务 PR 契约提示：
- 本仓库所有军团任务 PR 的正文首行必须保留 `Closes #<issue号>`（例如首行写 `Closes #39`），请勿删除或移到其他行。
- 请不要在本仓库新建 `.github/workflows/` 或添加任何 CI / e2e / 构建门禁工作流。
- 非军团开源协作 PR 也请在首行写 `Closes #<issue号>`（无对应 issue 时请先开 issue 说明提案）。
-->

## 变更说明 / Summary

<!-- 简要说明本 PR 改了哪些种子文件、解决什么问题、根因是什么（正读源码定位结论）。 -->

## 关联与范围 / Scope

- 关联 Issue：#（首行已写 `Closes #<issue号>` 时请与此一致）
- 本 PR 写面（允许改动的文件/目录清单）：
- 计划外文件改动说明（无则写「无」）：

## 种子 / 成品边界自查清单

- [ ] 未修改任何吸收树（`openbitfun`、`openalgo`、`lnfu` 原料树）内的源码；吸收树保持只读零改动。
- [ ] 所有持久改动均在种子侧文件并通过合成接缝生效；未把 `.lvpa/` 成品纳入 Git，也未以「在 `.lvpa/` 就地改」充当持久修复。
- [ ] 未新建 `.github/workflows/`，未引入 CI / e2e / 构建门禁工作流或干扰功能的垃圾判定/断言门。
- [ ] 无空桩、假实现、伪造数据或吞错冒充成功；缺真实数据仍按原生机制返回空/`null` 或真实错误。
- [ ] 未改动已测试通过的保护面（四象 `sixiang.js`、乾坤 `qiankun.js` 公式语义等）；若确需触碰，已说明根因与依据。
- [ ] 未提交 `.env`、`openalgo.db`、API Key、token、账户隐私数据、临时脚本或构建产物。
- [ ] Commit 信息一行 ≤72 字符、末尾带 issue 号；未强推 `main`、未推 tag、未创建 GitHub Release。

## 文档与源码事实核对清单

- [ ] 本 PR 未引入已废除描述：无 `GET /api/v1/orderflow` 旁路、无固定端口 `18741`、无 `proxy_port`、无未实现的 `data/.env` 镜像或 `data/openalgo.db` 自动迁移描述。
- [ ] 新增/修改的命令、路径、路由、端口字段、工具数与参数名已对照源码核实（例如：图表路由 `/charts`、建号 `/setup`、API Key `/apikey`、数据库 `app/db/openalgo.db`、MCP stdio 第三参数为 `http://127.0.0.1:<port>`、工具数 51/只读 37、派发工具 `SessionControl`/`SessionMessage`/`AgentSpawn`）。
- [ ] 涉及指标时准确区分：四象 `sixiang.js` 为副图 `pane`（`SZ=0, DL=1`），乾坤 `qiankun.js` 为主图 `onchart` 八色 K 线（固定周期常量 `T=1`），均走原生 `POST /api/v1/history` 且缺 `oi`/`delta` 置 `null`。
- [ ] 涉及调度时间的文档均如实标注硬编码 IST（`Asia/Kolkata`，比北京时间慢 2.5 小时，不可配）。
- [ ] 文档中的内部相对链接指向真实存在（或已确认在任务固定清单内）的文件；文本为 UTF-8 无 BOM 且无 `<连续问号>` 替代串。
- [ ] 未把未实测的构建、签名或安装验证结果写成「已通过」，未预填编造的 SHA256 哈希。

## 验证情况 / Verification

<!-- 按构建验收分工如实写明本段做了什么（如正读源码核对、仅按放行令跑构建命令、隔离实跑记录等），未做项明确写未做，严禁把自证写成已交叉复核。 -->
