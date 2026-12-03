# dsh-study 交接入口

继续开发 / 新会话续接，请先读：

1. `doc/交接-继续dsh-study.md`（当前状态、WIP、下一步）
2. `doc/dsh-study-全面升级实施总方案.md`（已确认决策、分类、路线、验收）

> 推送：DSH 自带 `git` 没有凭据助手；用系统 Git 走 Windows 凭据管理器：
> `"/d/Git/cmd/git.exe" -c credential.helper=wincred push origin main`
> 仓库本地已设 `http.version=HTTP/1.1`（当前网络下 HTTP/2 会挂起）。
> 重载：改版本后 `scripts/reload.mjs` 默认关停 2.5s 可能来不及，宿主会仍报旧 build；把关停与恢复之间的等待拉到 ≥8s（可用临时脚本先写 disabled: true、sleep 8、再写 false）再轮询 `/health`，实测可稳定切到新 build。

当前：**v1.75.0**；Phase 1A/1B/2/3/4 全量完成，Phase 5 全量验收已完成：`doc/验收-Phase5.md`（47 项离线 0 failed、22/22 接口、桌面抽查）。**v1.75.0 修复英语组卷**：英语蓝图对齐参考模拟卷（词汇 15/完形 10/阅读 20/翻译 6/写作 30），组卷随机化 + 按文章整组抽 + 跨卷避重（最近 6 卷权重，紧邻上卷 +4），长文优先；题库新增 8 篇 190–216 词长阅读与 2 篇完形（共 223 题）；旧短卷已删除。
