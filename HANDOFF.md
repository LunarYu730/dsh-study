# dsh-study 交接入口

继续开发 / 新会话续接，请先读：

1. `doc/交接-继续dsh-study.md`（当前状态、WIP、下一步）
2. `doc/dsh-study-全面升级实施总方案.md`（已确认决策、分类、路线、验收）

> 推送：DSH 自带 `git` 没有凭据助手；用系统 Git 走 Windows 凭据管理器：
> `"/d/Git/cmd/git.exe" -c credential.helper=wincred push origin main`
> 仓库本地已设 `http.version=HTTP/1.1`（当前网络下 HTTP/2 会挂起）。
> 本机 DNS 会把 github.com 解析到不可达 IP（hosts 里还有过期的 `140.82.112.3 github.com`，改 hosts 需管理员权限）。实测可用：`schannel` 后端 + 显式解析到可用 IP，推送命令：
> `"/d/Git/cmd/git.exe" -c credential.helper=wincred -c http.sslBackend=schannel -c http.version=HTTP/1.1 -c http.curloptResolve=github.com:443:140.82.114.3 push origin main`
> （若 140.82.114.3 失效，先用 `curl --resolve github.com:443:<ip> https://github.com` 试几个 GitHub IP，选返回 200 的。）
> 重载：改版本后 `scripts/reload.mjs` 默认关停 2.5s 可能来不及，宿主会仍报旧 build；把关停与恢复之间的等待拉到 ≥8s（可用临时脚本先写 disabled: true、sleep 8、再写 false）再轮询 `/health`，实测可稳定切到新 build。

当前：**v1.87.0**；ROI 1–6 全部完成。v1.84 阅读分段 + 目录式归类；v1.85 分组一键全部收起/展开；v1.86 折叠状态跨刷新记忆 + 组头「收起其他」；v1.87 **收尾四项**：浅色主题验收截图（应用重启后生效）、题库 `fields=list` 字段白名单（37 KB）、模考主观题人工评分（`POST /mock/grade` + 结果页评分区）、数据库题源 25 题（题库 427）、Uiverse Button/Input/Toast 视觉增强。npm test 52 项全绿。剩余可选：浅色主题逐页截图、字段白名单、模考主观题评分、数据库题源、Uiverse 视觉增强。
