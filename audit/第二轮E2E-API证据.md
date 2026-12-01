# 第二轮桌面 E2E —— API 层证据（e2e-r2 隔离档案）

> 生成方式：`node scripts/prepare-e2e-r2.mjs`（幂等：题库已存在时只重跑流程）。
> 档案：`e2e-r2`（独立 profile + 独立 libraryRoot），真实 author 档案未被触碰。
> 视觉/点击类步骤（E01/E02/E09/E15 对话框等）仍需在桌面 App 按 `audit/桌面端E2E-第二轮.md` 人工确认；本文件只提供 API 可验证部分。

| 编号 | 结果 |
|---|---|
| E03 新题默认值 | `{"added":1,"sourceVerify":"unverified","audit":"unreviewed"}` |
| E04 伪造官方来源 | `{"sourceType":"unknown","downgraded":true,"note":"E2E 测试数据：AI 生成练习（隔离档案）（调用方声称官方真题，入库按来源待核实处理，需人工来源核验）"}` |
| E05 伪造审核字段 | `{"auditIgnored":true}` |
| E06 部分审核 | `{"status":"unreviewed","answer":"reviewed","analysis":"unreviewed","partial":true}` |
| E07 完整审核 | `{"status":"reviewed","answer":"reviewed","analysis":"reviewed"}` |
| E08 人工来源核验 | `{"status":"verified","sourceType":"official_exam","by":"manual","history":1}` |
| E10 严格缺口 409 | `{"threw":true,"code":"paper-incomplete","gaps":"英语·词汇与语法 缺 19；英语·阅读理解 缺 19；…","papersBefore":0,"papersAfter":0}` |
| E11 单科组卷 | `{"itemCount":3,"gapCount":43,"realScore":9.5,"fullScore":150,"policy":"warn","unreviewed":3}` |
| E12 预览字段 | `{"stem":true,"passage":true,"sourceVerifyLabel":true,"contentAuditLabel":true}` |
| E13 Word 落盘 | `{"file":"出卷/E2E 英语单科卷.docx","exists":true,"bytes":1778}` |
| E14 备份/恢复 | `{"before":6,"afterRemove":5,"afterRestore":6,"ok":true}` |
| E15 删除自动备份 | `{"autoBackup":true,"removedId":"q_mx4z73vl_0"}` |
| E16 持久化 | `{"total":6,"forgedStatus":"reviewed","forgedSourceType":"official_exam"}` |

## 清理

删除 `<DSH_HOME>/dsh-study/profiles/e2e-r2` 与 `<DSH_HOME>/dsh-study/e2e-r2-library`（不影响真实档案）。
