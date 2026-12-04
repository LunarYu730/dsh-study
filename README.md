# dsh-study

> 专升本 / 考研 / 四六级都能用的**备考学习助手**：拍照归档 → 会话识别 → 逐题入库 → 复习调度 → 测评与门槛 → 组卷与导出。
> DSH 插件（宿主半 + 页面半），学习数据全在本机；联网仅发生在你主动触发的场景（见[隐私](#隐私)）。

![version](https://img.shields.io/badge/version-1.87.0-006FEE) ![tools](https://img.shields.io/badge/tools-54-brightgreen) ![license](https://img.shields.io/badge/license-MIT-blue)

## 它解决什么

错题本的通病是"记了不看"。这个插件把四件事串起来：

1. **入库**：手写错题拍照 → 复制进库（sha256 去重）→ 会话按题框选 → 逐题记录；题库带**来源分类**（官方真题 / 公开练习 / AI 原创练习 / 用户上传 / 待核实）与两套独立审核：**来源核验**（未核验 / 待核验 / 已核验 / 已拒绝，官方真题必须人工核验并留证据）与**内容审核**（答案、解析分别审核，两者都通过才算已审核），新题一律默认未审核、来源待核验；
2. **复习**：FSRS 简化版调度（stability / difficulty / lapses），到期自动出现在今日任务；
3. **诊断**：测评登记成达成率与门槛判定，知识点掌握度可回溯到具体错题；
4. **产出**：按考纲蓝图组卷（年份 / 考纲版本绑定，缺题明确报告不跨题型凑题）、错题本 Word、周报 Word、听写纸 Word、一键导入会话继续讲。

## 中英双语

页面右上角可切「中文 / English」；字典在 `locale/zh.json`、`locale/en.json`，接口 `GET /dsh-study/api/locale?lang=en`，未知语言回落中文。

## 15 个页签

| 页签 | 做什么 |
|---|---|
| **今天** | 默认首页：今日硬任务（到期复习 / 待确认 / 听写 / 补强 / 门槛），开始 / 稍后 / 跳过均留痕 |
| **收件箱** | 聚合待确认错题、到期错题、今日词包、逾期计划、近 7 天新资料、未达门槛，一键跳转处理 |
| **总览** | D-N 倒计时、今日任务、知识点掌握度热力条、四科进度、阶段门槛 |
| **推荐** | 每日推荐流：薄弱知识点、今日单词、今日一题、写作句型、热门快讯；每条学习推荐带理由，可标「不相关/已掌握/稍后」影响后续排序 |
| **冲刺** | D-N 倒计时、高频薄弱点 Top5、计时学习块（15/25/45 分钟，完成/暂停/跳过留痕）、今日一套 + 快捷入口 |
| **错题** | 看板（待确认 / 待复习 / 已完成）+ 列表现，详情可编辑、框选拆题、复习推进、8 类错因 + 三级提示阶梯 + 同知识点变式题、资料溯源；AI 老师三模式（讲透/引导/只出变式）结果可回写复习计划 |
| **测评** | 录入各题型得分；区分形成性（小测/周测，只记过程）与总结性（诊断/阶段/模考，参与达成率与门槛）、趋势 |
| **试卷** | 登记已出好的卷子、录分后自动生成测评、按考纲组卷（严格模式可选） |
| **计划** | 考试日 / 5 个阶段起止 / 任务日期都能自己调，改动进调整历史；自适应建议（门槛/积压/薄弱点/过载）预览确认后加入、可忽略 |
| **单词** | 今日词本（只放自己录入的词）、词库（txt/csv/json/zip/百词斩 zpk 导入，可单独练习不写入今日词本）、进度条、朗读、听写纸导出；多模式练习（拼写/听写/例句/选择，词库/今日词本双来源，成绩进分模式统计与复习阶段） |
| **资料** | 学习文件夹扫描导入、PDF 讲义索引 + 知识卡；资料关联知识点/章节/页码/段落/原句，可按知识点反查（命中字段 + 页码段落 + 摘要片段） |
| **题库** | 整卷识别沉淀的题目，来源/审核/生命周期（可练习·待审核·可正式组卷·停用）可标记，英语阅读/完形有质量闸门（文章/证据段落/答案/解析/空位完整），写作/翻译可登记评分 rubric，数学计算/证明可做独立数值校验（answerExpr + 抽样点 + 定义域/边界 + 推导等式复核），计算机版本敏感题绑定适用版本/知识点依据（明确版本未绑定会阻断），C 语言代码题绑定编译环境与测试用例（gets/未定义行为/除零会阻断；只静态检查不执行代码），题目可编辑（生成新版本，历史卷不变），按知识点或蓝图抽题组卷；题库/试卷可导出 JSON/CSV，题库可导入 JSON/CSV（先预演、审核与来源核验重置） |
| **练习** | 互动练习：填空题 / 阅读理解 / 题组（试卷），本地判分不调模型；作答前不显示答案，完成后写 practice.answer / practice.complete 学习事件，未完成练习可续学；阅读理解文章可点词查义（LWT 风格），标记生词/在学/已会并回收进今日词本 |
| **打字** | 两栏练习 + 统计（CPM / 准确率 / 薄弱词） |
| **设置** | 学习节奏、档案、学习文件夹、导出备份 |

## v1.76–v1.83 新增能力

- **三科组卷**：高等数学 / C 语言 / 计算机专业基础按参考模拟卷结构出卷（150 分，缺口 0 才落盘；随机抽题 + 跨卷避重）
- **模考严格模式**：试卷页「模考」→ 全屏倒计时作答 → 客观题自动判分、主观题待人工、结果面板含错题解析
- **练习设置**：题型 / 题量 / 来源科目 / 只抽已审核题（与正式组卷同一套闸门）
- **批量撤销 / 操作记录**：批量删除、标记、改生命周期后可一键撤销；题库「操作记录」Modal 可追溯
- **导航折叠 + 页面状态保持**：宽屏侧栏可收起到 64px（记忆偏好）；已访问页签 keep-alive，筛选/搜索/滚动不丢
- **性能**：JSON 响应 >2KB 启用 gzip，试卷列表摘要（324KB → 16.7KB），题库列表 compact 模式

## 54 个会话工具

会话里直接说人话即可，模型会调对应工具：

- **入口**：`study_status` `study_overview` `study_tasks_today` `study_daily_feed` `study_events` `study_metrics`
- **错题**：`study_import_images` `study_split_page` `study_mistake_update` `study_mistakes_list` `study_mistake_search` `study_grading_summary` `study_review` `study_explain_mistake`
- **测评/试卷**：`study_assessment_add` `study_report` `study_paper_save` `study_paper_from_bank`
- **题库**：`study_question_add` `study_question_edit` `study_questions_list` `study_question_quality` `study_passage_add`
- **练习**：`study_practice_start` `study_practice_answer` `study_practice_status`
- **上下文查词/回收**：`study_word_lookup` `study_word_mark` `study_word_recycle`
- **导入导出**：`study_questions_export` `study_questions_import` `study_papers_export`
- **计划/单词/资料/状态**：`study_plan_adjust` `study_word_add` `study_word_deck` `study_word_import_file` `study_resource_save` `study_resource_import_folder` `study_card_save` `study_state_update` `study_set_folder`
- **诊断与协作**：`study_mastery` `study_open_in_session` `study_remove_record` `study_typing_stats`
- **导出**：`study_export_report` `study_export_dictation` `study_export_backup`
- **多档案**：`study_profile_list` `study_profile_create` `study_profile_switch`

## 安装

插件是 DSH 的 bundle plugin，装进当前 profile 即可（示例为 desktop profile）：

```bash
# 1. 放到 profile 的 node_modules 下（或建软链）
ln -s /path/to/dsh-study ~/.dsh/profiles/desktop/node_modules/dsh-study   # Windows 用 junction
# 2. 在 ~/.dsh/profiles/desktop/cordis.patch.yml 里挂载
#    - insert: [{ id: dsh-study, name: dsh-study }]
# 3. 重启 DSH（或热重载插件）
```

仓库里的 `scripts/install.sh` / `scripts/link.mjs` / `scripts/patch-profile.mjs` 已经把上面三步脚本化；
装好后 `GET /dsh-study/api/health` 应返回 `ok: true`。

## 数据在哪

| 内容 | 位置 |
|---|---|
| 题库文件（图片） | 库根，默认 `~/Desktop/错题集/<科目>/<年-月>/<日期>-序号.jpg` |
| 索引（JSONL） | `~/.dsh/dsh-study/profiles/<档案>/`（mistakes / questions / assessments / papers / words / cards / typing 等） |
| 全局设置 | `~/.dsh/dsh-study/config.json` |
| 组卷 Word | 库根 `出卷/` |

**卸载不删数据**：索引和题图都不在插件目录里。备份用页面的「导出备份」或 `study_export_backup`（zip + manifest，含全部索引文件）；恢复用 `POST /dsh-study/api/backup/restore`（校验 manifest 与白名单，覆盖档案索引）。破坏性操作（如 schema 迁移）执行前自动备份 `.bak-<时间戳>`。

## 隐私

- **核心学习数据零外发**：索引、题图、试卷、词表都只在本机读写；识别与讲解发生在 DSH 会话里（由你在会话中使用的模型完成）；
- **联网仅在用户主动触发时发生**：快讯 RSS 订阅、词表/资料链接下载；**公开资料网页抓取/粘贴导入已按用户决策停用**（`allowPublicImport` 默认 false，路由返回 403），未经重新授权与安全边界评审不启用；
- 图片只在本机复制与读取；路径默认落在当前用户桌面。

## 自测

```bash
npm test   # 26 个用例：归档去重 / 裁题搜索复习 / 编辑旋转 / 数据层 / L2 缩略图 / 资料复制 /
           # 题目审核（含来源核验）/ 组卷规则回归 / schema v2 校验（含来源防伪负例）/ 备份恢复演练 /
           # 蓝图算术与来源校验 / 工具 schema / client 语法 / 蓝图门禁
# 图像类 3 个用例需要 TEST_IMAGE 指向一张真实错题图才运行；
# HTTP 端到端 selftest 需 DSH_STUDY_LIVE_SELFTEST=1 显式授权（临时档案，不污染真实数据）。
```

## 目录

```
index.js           宿主入口（注册路由 + 54 个工具）
lib/service.js     业务核心（错题/测评/试卷/计划/单词/资料/题库/练习/查词/审核/备份恢复/导出）
lib/schedule.js    复习排程（单词阶段/FSRS 简化版/词包配置）
lib/service-files.js 档案数据文件路径
lib/question-quality.js 题目形状/质量校验（数学/计算机/C语言/英语闸门）
lib/practice.js     互动练习纯逻辑（脱敏/洗牌/判分/摘要）
lib/words.js        单词/查词纯工具（模式/答案归一化/上下文去重）
lib/transfer.js     题目/试卷导入导出纯工具（CSV 转义/表头/序列化）
lib/events.js       学习事件目录/命名/形状
lib/log.js          日志脱敏
lib/http.js        /dsh-study/api 路由
lib/tools.js       会话工具定义
lib/blueprints.js  考纲蓝图配置（院校/专业/年份/考纲版本/来源依据）
lib/session.js     把记录导入成新的 DSH 会话
lib/docx.js        零依赖 DOCX + ZIP 写入/读取器
client-src/boot.js 页面源模板（共享工具/样式/注册 + StudyPage 壳，构建入口）
client-src/parts/  20 个页面/组件片段（12 个页签 + 错题详情/裁题/页头/ProfileBar/StudyPage 等）
client.js          页面（由 client-src 构建生成，13 个页签，HeroUI 风格）
SPEC.md            需求与验收口径（先读这个）
audit/             整改评估任务书与浏览器 E2E 验收清单
```

## 开发：改页面

DSH 浏览器 ModuleLoader 不支持相对路径 require，客户端插件只能提供单个 `client.js`。
页面源在 `client-src/boot.js` + `client-src/parts/*.js`（共享同一 factory 作用域的普通函数片段），
改完运行：

```bash
npm run build:client   # 生成 client.js
npm test               # 会校验 client.js 与 client-src 一致
```

不要直接改 `client.js`；`scripts/check-client-build.mjs` 会在两者不一致时直接失败。

## 许可

MIT。见 [LICENSE](LICENSE)。

数据与隐私说明见 [PRIVACY.md](PRIVACY.md)；性能基准 `npm run bench`，隐私静态检查 `npm run privacy:check`。
