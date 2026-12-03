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

当前：**v1.82.0**；Phase 1A/1B/2/3/4 全量完成，ROI 1–6 全部落地：v1.75 英语组卷；v1.76 高数/C/计基三科 + 模拟卷；v1.77 批量撤销；v1.78 导航折叠/状态保持；v1.79 统一收件箱；v1.80 模考严格模式；v1.81 练习设置；v1.82 **主题验收 + 性能基线**（Token 审计无写死深色底；`scripts/perf-baseline.mjs`，常规接口 p95 17–52ms；浅色逐页截图需重启客户端，清单见 `doc/验收-主题与性能-2026-12-04.md`）。smoke 51 项全绿。下一步：性能优化（/questions 252KB、/papers 288KB 分页/裁剪）+ 文档收尾。
