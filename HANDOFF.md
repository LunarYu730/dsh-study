# dsh-study 交接入口

继续开发 / 新会话续接，请先读：

1. `doc/交接-继续dsh-study.md`（当前状态、WIP、下一步）
2. `doc/dsh-study-全面升级实施总方案.md`（已确认决策、分类、路线、验收）

> 推送：DSH 自带 `git` 没有凭据助手；用系统 Git 走 Windows 凭据管理器：
> `"/d/Git/cmd/git.exe" -c credential.helper=wincred push origin main`
> 仓库本地已设 `http.version=HTTP/1.1`（当前网络下 HTTP/2 会挂起）。

当前：**v1.74.0**；Phase 1A/1B/2/3/4 全部完成（批量、专注、响应式），`npm test` 全绿，宿主已重载。**Phase 5 全量验收已完成**：`doc/验收-Phase5.md`（47 项离线 0 failed、22/22 接口、桌面抽查），无未完成功能。
