# dsh-study 交接入口

继续开发 / 新会话续接，请先读：

1. `doc/交接-继续dsh-study.md`（当前状态、WIP、下一步）
2. `doc/dsh-study-全面升级实施总方案.md`（已确认决策、分类、路线、验收）

> 推送：DSH 自带 `git` 没有凭据助手；用系统 Git 走 Windows 凭据管理器：
> `"/d/Git/cmd/git.exe" -c credential.helper=wincred push origin main`
> 仓库本地已设 `http.version=HTTP/1.1`（当前网络下 HTTP/2 会挂起）。
> 重载：改版本后 `scripts/reload.mjs` 默认关停 2.5s 可能来不及，宿主会仍报旧 build；把关停与恢复之间的等待拉到 ≥8s（可用临时脚本先写 disabled: true、sleep 8、再写 false）再轮询 `/health`，实测可稳定切到新 build。

当前：**v1.77.0**；Phase 1A/1B/2/3/4 全量完成。v1.75 修复英语组卷（长阅读+随机化+避重）；v1.76 完成高数/C/计基三科蓝图与题库（223 → 402）并出三张 150 分模拟卷（缺口 0），修 quality 序列化缺陷、建 `doc/uiverse-ledger.md`；v1.77 完成**批量撤销 + 操作记录**（operations.jsonl、GET /operations、POST /operations/undo、题库「操作记录」Modal 与撤销 toast），smoke 48 项全绿。下一步：导航折叠 + 页面切换状态保持（UI P0）。
