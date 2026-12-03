# dsh-study 交接入口

继续开发 / 新会话续接，请先读：

1. `doc/交接-继续dsh-study.md`（当前状态、WIP、下一步）
2. `doc/dsh-study-全面升级实施总方案.md`（已确认决策、分类、路线、验收）

> 推送：DSH 自带 `git` 没有凭据助手；用系统 Git 走 Windows 凭据管理器：
> `"/d/Git/cmd/git.exe" -c credential.helper=wincred push origin main`
> 仓库本地已设 `http.version=HTTP/1.1`（当前网络下 HTTP/2 会挂起）。
> 重载：改版本后 `scripts/reload.mjs` 默认关停 2.5s 可能来不及，宿主会仍报旧 build；把关停与恢复之间的等待拉到 ≥8s（可用临时脚本先写 disabled: true、sleep 8、再写 false）再轮询 `/health`，实测可稳定切到新 build。

当前：**v1.76.0**；Phase 1A/1B/2/3/4 全量完成，Phase 5 验收完成。**v1.75.0 修复英语组卷**（长阅读 + 随机化 + 跨卷避重）。**v1.76.0 完成高数/C/计算机基础三科**：蓝图对齐参考卷（高数 12/6/5+2、C 30/10/10/8/2、计基 50/20/20/4，均 150 分），题库 223 → 402（+25/+60/+94），三张模拟卷缺口 0 已落 Word；修复质量工具无 math 元数据的序列化缺陷；新增 `doc/uiverse-ledger.md`。下一步：批量撤销/操作记录（UX13/UX18）。
