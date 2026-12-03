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

当前：**v1.83.0（交付终态）**；Phase 1A/1B/2/3/4 与 ROI 1–6 全部完成，验收汇总见 `doc/验收-v1.76-v1.83.md`：8 个版本批次、题库 402 题、6 张试卷、npm test 52 项 failed 0、acceptance 22/22。剩余可选事项：浅色主题逐页截图（需重启客户端）、题库字段白名单、模考主观题人工评分、数据库题源、Uiverse 视觉增强（决策 D5 暂缓）。
