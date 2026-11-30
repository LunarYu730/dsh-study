# dsh-study

> 专升本 / 考研 / 四六级都能用的**本地错题闭环**：拍照归档 → 会话识别 → 逐题入库 → 复习调度 → 测评与门槛 → 组卷与导出。
> DSH 插件（宿主半 + 页面半），**零网络请求**，数据全在本机。

![version](https://img.shields.io/badge/version-1.4.0-006FEE) ![tools](https://img.shields.io/badge/tools-31-brightgreen) ![license](https://img.shields.io/badge/license-MIT-blue)

## 它解决什么

错题本的通病是"记了不看"。这个插件把四件事串起来：

1. **入库**：手写错题拍照 → 复制进库（sha256 去重）→ 会话按题框选 → 逐题记录；
2. **复习**：FSRS 简化版调度（stability / difficulty / lapses），到期自动出现在今日任务；
3. **诊断**：测评登记成达成率与门槛判定，知识点掌握度可回溯到具体错题；
4. **产出**：错题本 Word、周报 Word、听写纸 Word、题库组卷、一键导入会话继续讲。

## 中英双语

页面右上角可切「中文 / English」；字典在 `locale/zh.json`、`locale/en.json`，接口 `GET /dsh-study/api/locale?lang=en`，未知语言回落中文。

## 8 个页签

| 页签 | 做什么 |
|---|---|
| **总览** | D-N 倒计时、今日任务、知识点掌握度热力条、四科进度、阶段门槛 |
| **错题** | 看板（待确认 / 待复习 / 已完成）+ 列表现，详情可编辑、框选拆题、复习推进、导入会话 |
| **测评** | 录入各题型得分、达成率、门槛判定、趋势 |
| **试卷** | 登记已出好的卷子、录分后自动生成测评、从题库组卷 |
| **计划** | 考试日 / 5 个阶段起止 / 任务日期都能自己调，改动进调整历史 |
| **单词** | 今日词包（默认 20，到期优先）、进度条、朗读、听写纸导出 |
| **资料** | PDF 讲义索引 + 知识卡 |
| **题库** | 整卷识别沉淀的题目，按知识点抽题组卷 |

## 31 个会话工具

会话里直接说人话即可，模型会调对应工具：

- **入口**：`study_status` `study_overview` `study_tasks_today`
- **错题**：`study_import_images` `study_split_page` `study_mistake_update` `study_mistakes_list` `study_mistake_search` `study_grading_summary` `study_review`
- **测评/试卷**：`study_assessment_add` `study_report` `study_paper_save` `study_paper_from_bank`
- **题库**：`study_question_add` `study_questions_list`
- **计划/单词/资料**：`study_plan_adjust` `study_word_add` `study_word_deck` `study_resource_save` `study_card_save` `study_state_update`
- **诊断与协作**：`study_mastery` `study_open_in_session` `study_remove_record`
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
| 索引（JSONL） | `~/.dsh/dsh-study/profiles/<档案>/mistakes.jsonl` 等 |
| 全局设置 | `~/.dsh/dsh-study/config.json` |

**卸载不删数据**：索引和题图都不在插件目录里。备份用页面的「导出备份」或 `study_export_backup`（zip + manifest）。

## 隐私

- 运行时**不发任何网络请求**，不调用模型：识别、讲解、出题全部发生在 DSH 会话里；
- 图片只在本机复制与读取；路径默认落在当前用户桌面；
- 唯一的对外依赖是宿主本身。

## 自测

```bash
npm test   # 7 个用例：归档去重 / 裁题搜索复习 / 编辑旋转 / 数据层 / L2 缩略图 / 资料复制 / HTTP 端到端
```

## 目录

```
index.js           宿主入口（注册路由 + 31 个工具）
lib/service.js     业务核心（错题/测评/试卷/计划/单词/资料/题库/掌握度/导出）
lib/http.js        /dsh-study/api 路由
lib/tools.js       会话工具定义
lib/session.js     把记录导入成新的 DSH 会话
lib/docx.js        零依赖 DOCX + ZIP 写入器
client.js          页面（8 个页签，HeroUI 风格）
SPEC.md            需求与验收口径（先读这个）
```

## 许可

MIT。见 [LICENSE](LICENSE)。