# dsh-study · 规格说明（SPEC）

> 版本：v1.1 · 2026-11-30
> 用途：新会话（创造模式）开工的唯一依据。实现时不重新讨论方案，只按本文执行；要改先改本文。
> 一句话：**会话做重活，插件管数据；文件归用户，照片只做校对。**
> v1.1 变更：从「个人定制」升级为「通用版」——考试/科目/阶段/知识点全部可配置，支持多档案；作者本人的 2027 安徽专升本档案作为默认模板。

---

## 1. 项目定义

| 项 | 内容 |
|---|---|
| 包名 / 显示名 | `dsh-study` |
| 形态 | DSH bundle（host 半 + client 半），ESM |
| 目标 | **通用备考学习助手**：在任意考试类型（专升本/考研/四六级/自考/期末…）下提供学习状态、错题库、阶段测评、出卷、计划、单词、资料，七块能力与一个老师角色 |
| 用户形态 | **多档案**：一台机器可存多个用户、多个考试；档案间数据隔离，可切换 |
| 首次使用 | 启动向导：选模板 → 填考试日/科目/目标分 → 选库目录 → 生成档案 |
| 不做 | 不做题库平台、不做网课播放器、不代替用户做题、不做推送提醒 |
| 数据归属 | 图片/文档在用户自己选的库根目录（默认 `~/dsh-study-library`，作者为 `Desktop/edu`）；插件只写索引与状态 |

### 1.1 角色边界（最重要的一张表）

| 事 | 谁做 | 在哪 |
|---|---|---|
| 拍照、手写作答、打印 | 用户 | 手机 / 纸面 |
| 识别、校对、出卷、生成 Word/PDF、计划建议、答疑 | 会话（DeepSeek + 老师预设） | DSH 会话 |
| 归档、建索引、统计、播放、展示 | 插件 | 浏览器页面 + 后台 API |

插件**不调用模型**；会话**不承担存储**。

---

## 2. 档案与考试配置

### 2.1 可配置项（通用）

| 配置 | 说明 | 默认来源 |
|---|---|---|
| 考试类型 | 专升本 / 考研 / 四六级 / 自考 / 期末 / 其他 | 模板 |
| 考试日期 | 倒计时与阶段划分的基准 | 用户填写 |
| 科目与满分 | 任意数量科目，各带满分/目标/保底 | 模板 + 可改 |
| 题型与分值 | 每科的题型、名称、卷面分值 | 模板 + 可改 |
| 阶段划分 | 由考试日倒推，或用户自定义日期 | 模板 + 可改 |
| 门槛规则 | 表达式形式（达成率/正确率/模考分） | 模板 + 可改 |
| 知识点树 | 按考纲导入、由 AI 生成或手改，带版本号 | 模板 + 可改 |
| 库目录 | 错题图片/出卷/资料的落盘根目录 | 用户选择 |
| 语言 | 界面文案 locale | 系统语言 |

### 2.2 多档案与模板

- 档案 = 一份 `profile.json` + 一份知识点树 + 一个数据目录
- 路径：`$DSH_HOME/dsh-study/profiles/<profileId>/`
- 内置模板（随包发布）：`zhuan-sheng-ben-anhui-cs`（作者本人）、`kaoyan-generic`、`cet4`、`final-exam`
- 模板只是初始值，向导里全部可改
- 切换档案不重启，页面左上角切换

### 2.3 示例档案（作者本人 · 默认模板，非写死规则）

> 下面是 `zhuan-sheng-ben-anhui-cs` 模板的内容，仅作为默认值示例。

- 2027 安徽专升本，计算机科学与技术，公办为目标
- 考试日：2027-04-17（预计，以省考试院公告为准）
- 四科，各 150：高等数学、英语、计算机专业基础、C 语言，总分 600
- 公共课合格线（2026 理科）：80 分
- 目标分：高数 85 / 英语 105 / 计基 130 / C 130（总分 450）；保底 70 / 90 / 115 / 115（总分 390）
- 21 周（2026-11-23 → 2027-04-16），五个阶段：
  0 转轨 11/23–12/20 · 1 基础 12/21–1/17 · 2 强化 1/18–2/28 · 3 真题 3/1–3/28 · 4 冲刺 3/29–4/16
- 3 月两次模考定档：≥470 合肥大学 / 430–470 阜师 / 330–430 蚌埠 / <330 民办

#### 学习现实（决定默认参数）

- 高考数学 50+/150，基础差；英语四级已过、六级 417（存量最好）
- C 语言学得轻松但零编程练习；计基记忆型
- 内容进度超前约 9 周，**做题量接近 0**（最大风险）
- 唯一稳定时段：下午 14:00–17:00；注意力时长短、拖延严重
- 三档执行：A 50 分钟 / B 3 小时 / C 满配；不许连续两天 A

### 2.4 硬约束

- 手机拍照通过 DSH Go + remote 连电脑（已实测：2026-11-24 21 张 JPEG 成功落到附件库）
- 页面必须能点选、录入、看趋势；数据跨会话、跨重启长期保存
- 出卷/生成文件在会话里做（Word/PDF），插件只登记
- 图片存储分层，原图限期清理

---

## 3. 核心原则

1. **数据是主，图是校对凭据**：结构化数据永久保存；题图裁剪用于核对；原图限期清理。
2. **文件归用户**：图片进用户选择的 `<库根>/{科目}/{年-月}/`，卸载插件不丢。
3. **插件不算模型**：所有生成类工作在会话，插件只读写本地数据。
4. **会话与页面写同一份数据**：两条入口，带时间戳，后来居上。
5. **不猜**：识别结果逐题回显；低置信标黄并留图；不确定的符号写占位符。
6. **不推送**：所有提示只在页面内显示。

---

## 4. 系统架构

```
手机 DSH Go ──remote──┐
PC 会话上传 ──────────┼──→ 会话层（DeepSeek + 老师预设）
PDF 资料 ─────────────┘        │  工具 study_*  ←→  HTTP 客户端
                               ▼
                    dsh-study 插件（host）
                    ├ library   归档/压缩/去重
                    ├ store     索引读写
                    ├ api       /dsh-study/api/*
                    └ tools     给智能体用
                               │
              ┌────────────────┴────────────────┐
              ▼                                 ▼
   ~/.dsh/dsh-study/profiles/<id>/    <库根>/{科目}/{年-月}/
   （索引与状态，几 MB）              （L2 题图 + 出卷文件）
                               │
                               ▼
                    client 半（页面，slots）
```

### 4.1 三条典型时序

**A. 拍照归档**

```
用户拍照 → DSH Go 上传 → 附件库
→ 用户在会话说「归档，计算机基础」
→ agent 调 study_import_images({subject, images:[{attachmentId,...}]})
→ 插件：readImage → EXIF 转向 → 裁题区 → 压缩 → sha256 去重 → 写 edu/科目/年月/
→ 写 mistakes.jsonl (status=pending)
→ agent read_image 读落盘文件 → 识别 → study_mistake_update
→ 页面出现缩略图与已识别状态
```

**B. 周测/出卷**

```
周日 20:00（或用户随时说）
→ 页面提示「本周周测该出了」/ 用户开口
→ agent 按 state.json 的已学范围 + 考纲配比检索/自编
→ study_paper_save（校验：分值、题量、答案、解析、来源）
→ 生成 Word/PDF 到 edu/出卷/
→ 页面「试卷」页登记：未做 → 已做 → 已批改
```

**C. 复习回看**

```
页面总览：今日到期 N 道 / 阶段门槛状态 / 四科达成率
→ 点错题 → 看原题图 + 解析 + 关联知识卡
→ 问「我以前错过类似的吗」→ agent 调 study_mistake_search
```

---

## 5. 信息架构（页面）

左侧栏一个入口 `dsh-study`，主区整页，七个子页签：

`总览 · 错题 · 测评 · 试卷 · 计划 · 单词 · 资料 · 设置`

页面左上角为**档案切换器**（多档案）；首次进入无档案时进入启动向导。

### 5.1 总览

| 区块 | 内容 | 交互 |
|---|---|---|
| 倒计时 | D-天数、当前阶段与起止 | 只读 |
| 当前进度 | 四科各在哪一章（来自 state.json） | 点 → 计划页编辑 |
| 四科达成率 | 最近实测 / 目标分、差值 | 点 → 测评页筛该科 |
| 阶段门槛 | 每条门槛：通过 / 未达 / 未测 + 当前值 | 点 → 展开差距说明 |
| 去做 | 出卷 / 录错题 / 听写 三个入口 | 点 → 引导去会话或上传 |
| 今日任务 | 计划生成的 3 条（最多） | 勾选写回 logs |
| 今日到期 | 错题复习到期 N 道 / 单词复习 N 个 | 点 → 对应页 |
| 最近动态 | 最近 5 条 | 点 → 详情 |

### 5.2 错题

- 顶部：**待归档区**（已上传未识别）
- 搜索框：关键词 / 知识点 / 「类似这道」
- 筛选：科目、知识点、错误类型、复习状态、时间
- 列表：缩略图 + 题干摘要 + 知识点 + 状态
- 详情：题图（L2）、题干、我的答案、正解、解析、来源、关联知识卡、变式题
- 操作：标记已复习、出变式、在文件夹中显示

### 5.3 测评

- 录入：科目 → 卷型（诊断/阶段/周测/模考/小测）→ 各题型得分/满分 → 耗时
- 单次报告：题型达成率、知识点红黑榜、与目标差、一句话结论（规则生成）
- 趋势：达成率随日期折线；可切换科目
- 对比：任选两次测评，逐项 delta

### 5.4 试卷

- 列表：卷名、范围、题数、生成时间、状态（未做/已做/已批改）
- 详情：题目结构摘要、来源占比、质量报告、文件路径（打开/打印）
- 操作：录分（自动写一条 assessment）、重新生成、导出

### 5.5 计划

- 五阶段时间线，当前周高亮
- 本周任务（来自 plans.json），可勾选
- 学习状态编辑（章节 / 集数 / 自评掌握度）
- 调整历史：时间、原因、改了哪几周

### 5.6 单词

- 词表：单词、音标、释义、状态（待听写/易错/已掌握）
- 批量录入（一行一个，可带音标释义）
- 播放器：顺序/随机、间隔、重复次数；播放时不显示拼写
- 导出听写纸（带格子的 Word，A4 一页 20 词）
- 标记：已听写 / 易错

### 5.7 资料

- PDF 列表：标题、科目、页数、摘要、标签
- 检索：「哪份资料讲过洛必达」
- 操作：打开原文、编辑摘要、关联知识点

### 5.8 设置

- 档案：新建（向导）/ 切换 / 重命名 / 删除 / 导出 / 导入
- 考试：考试日、科目增删、满分/目标/保底
- 存储：库目录选择、图片最大边长、质量、原图保留天数
- 模板：从模板重建知识点树（替换不迁移历史）
- 隐私：一键清空本档案数据（二次确认）
- 语言：中文 / English

---

## 6. 数据模型

### 6.1 位置

| 类型 | 路径 |
|---|---|
| 档案数据（每档案一份） | `$DSH_HOME/dsh-study/profiles/<profileId>/` |
| 索引与状态 | 同上目录：`profile.json`、`state.json`、`*.jsonl` |
| 图片库 | 用户选择：`<库根>/{科目}/{年-月}/`（默认 `~/dsh-study-library`） |
| 出卷产物 | 用户选择：`<库根>/出卷/` |
| 资料 PDF | 用户选择：`<库根>/资料/` |
| 缩略图缓存 | `$DSH_HOME/dsh-study/profiles/<profileId>/cache/thumbs/` |

写入规则：单文件 tmp + rename 原子写；事件类 JSONL 追加；每次写前保留 `.bak`。

### 6.2 `profile.json`（每个档案一份）

```json
{
  "version": 2,
  "profileId": "anhui-cs-2027",
  "template": "zhuan-sheng-ben-anhui-cs",
  "locale": "zh",
  "exam": { "type": "专升本", "date": "2027-04-17", "province": "安徽", "major": "计算机科学与技术" },
  "subjects": {
    "math":    { "name": "高等数学", "full": 150, "target": 85,  "floor": 70  },
    "english": { "name": "英语", "full": 150, "target": 105, "floor": 90  },
    "cs":      { "name": "计算机专业基础", "full": 150, "target": 130, "floor": 115 },
    "c":       { "name": "C 语言", "full": 150, "target": 130, "floor": 115 }
  },
  "itemTypes": {
    "math":    [ { "key": "choice", "name": "单项选择", "full": 48 }, { "key": "fill", "name": "填空", "full": 24 }, { "key": "calc", "name": "计算", "full": 78 } ],
    "english": [ { "key": "reading", "name": "阅读", "full": 40 }, { "key": "grammar", "name": "语法单选", "full": 30 }, { "key": "writing", "name": "作文", "full": 30 }, { "key": "translate", "name": "翻译/完形", "full": 50 } ],
    "cs":      [ { "key": "choice", "name": "单项选择", "full": 45 }, { "key": "judge", "name": "判断", "full": 20 }, { "key": "fill", "name": "填空", "full": 25 }, { "key": "short", "name": "简答", "full": 30 }, { "key": "opstep", "name": "操作（写步骤）", "full": 30 } ],
    "c":       [ { "key": "choice", "name": "单项选择", "full": 30 }, { "key": "fill", "name": "填空", "full": 20 }, { "key": "read", "name": "读程序", "full": 40 }, { "key": "fix", "name": "改错", "full": 20 }, { "key": "program", "name": "编程", "full": 40 } ]
  },
  "phases": [
    { "id": 0, "name": "转轨", "start": "2026-11-23", "end": "2026-12-20" },
    { "id": 1, "name": "基础", "start": "2026-12-21", "end": "2027-01-17" },
    { "id": 2, "name": "强化", "start": "2027-01-18", "end": "2027-02-28" },
    { "id": 3, "name": "真题", "start": "2027-03-01", "end": "2027-03-28" },
    { "id": 4, "name": "冲刺", "start": "2027-03-29", "end": "2027-04-16" }
  ],
  "gates": [
    { "phase": 1, "metric": "math.calc.correctRate", "op": ">=", "value": 0.70, "label": "高数计算题正确率 ≥70%" },
    { "phase": 2, "metric": "subject.attainment", "op": ">=", "value": 0.85, "label": "四科达成率 ≥85%" },
    { "phase": 3, "metric": "mock.avg", "op": ">=", "value": 330, "label": "两次模考均分 ≥330" },
    { "phase": 4, "metric": "mock.floor", "op": ">=", "value": 390, "label": "全真模考 ≥390" }
  ],
  "library": { "root": "<用户选择>", "papers": "<库根>/出卷", "resources": "<库根>/资料" },
  "storage": { "imageMaxEdge": 1200, "jpegQuality": 75, "keepOriginalDays": 7, "keepOriginal": false },
  "schedule": { "weeklyTest": { "weekday": 7, "time": "20:00" } }
}
```

### 6.3 `knowledge.json`（知识点树，按考纲版本化）

```json
{
  "version": "ah-2026",
  "note": "2027 考纲发布后替换本文件并升版本号，历史数据不受影响",
  "subjects": {
    "math": { "chapters": [ { "name": "函数、极限与连续", "points": ["定义域", "极限计算", "连续与间断"] } ] },
    "english": { "chapters": [ { "name": "阅读理解", "points": ["细节题", "主旨题", "推断题"] } ] },
    "cs": { "chapters": [ { "name": "Windows 7", "points": ["文件操作", "控制面板"] } ] },
    "c": { "chapters": [ { "name": "数组", "points": ["一维数组", "二维数组", "排序"] } ] }
  }
}
```

### 6.4 `state.json`（学习状态，会话可写）

```json
{
  "updatedAt": "2026-11-30T15:40:00+08:00",
  "startLevel": "非零基础（高考数学 50+，四级已过）",
  "subjects": {
    "math":    { "chapter": "函数、极限与连续", "status": "done",     "episodes": 12, "selfRating": 3 },
    "english": { "chapter": "词汇与语法",       "status": "learning", "selfRating": 4 },
    "cs":      { "chapter": "Windows 7",        "status": "learning", "episodes": 6, "selfRating": 3 },
    "c":       { "chapter": "函数",             "status": "learning", "episodes": 8, "selfRating": 4 }
  },
  "history": [
    { "at": "2026-11-30T15:40:00+08:00", "source": "chat",
      "raw": "高数第 1 章学完了，C 语言到函数了",
      "changes": ["math: 函数、极限与连续 → done", "c: → 函数（learning）"] }
  ]
}
```

规则：
- `status` ∈ `not-started | learning | done`
- 会话写入必须附 `raw`（原话），供回溯
- 歧义（“学到”=正在学 or 学完）先回问一句，不猜
- 页面编辑与会话写入都写 `history`，带 `source`（`chat` | `page`）

### 6.5 `mistakes.jsonl`

```json
{
  "id": "m_20261130_001",
  "subject": "cs",
  "file": "计算机基础/2026-11/2026-11-30-001.jpg",
  "thumb": "cache/thumbs/9f2c1a.jpg",
  "sha256": "9f2c1a…",
  "bytes": 214567,
  "point": "原码/反码/补码",
  "type": "concept",
  "verdict": "marked-wrong",
  "gradedBy": "mark",
  "studentAnswer": "1",
  "errorReason": "concept",
  "subtype": null,
  "stem": "计算机中正数的数符位为（），其原码、反码、补码…",
  "myAnswer": "1",
  "rightAnswer": "0",
  "analysis": "正数三码相同，符号位为 0…",
  "source": { "kind": "photo", "assessmentId": null, "paperId": null },
  "confidence": 0.92,
  "status": "done",
  "review": { "stage": 0, "nextAt": "2026-12-01", "history": [] },
  "createdAt": "2026-11-30T15:45:00+08:00"
}
```

- `type` ∈ `concept | calc | reading | method | careless`
- `status` ∈ `pending | done | needs-check`
- `confidence` < 0.7 → 标黄，强制保留 L2 题图
- `verdict` ∈ `marked-wrong | ai-wrong | correct | uncertain | blank-unknown`（批改结论，见 8.2）
- `gradedBy` ∈ `mark | ai | user`（这题谁判的：老师红笔 / AI / 用户）
- `studentAnswer`：学生原始作答（从图里读到的，不是正解）
- `errorReason` ∈ `concept | calc | reading | method | careless`（可空）
- `subtype` ∈ `unknown | time | skip`（空白题与“未完成”清单用，可空）
- 识别结果先写 `status=pending`，回显确认后才置 `done`；`uncertain` 强制保留 L2 题图

### 6.6 `assessments.jsonl`

```json
{
  "id": "a_20261130_math_01",
  "date": "2026-11-30",
  "subject": "math",
  "kind": "weekly",
  "phase": 0,
  "durationMin": 60,
  "totalScore": 62,
  "fullScore": 150,
  "items": [
    { "type": "choice", "score": 20, "full": 48 },
    { "type": "fill", "score": 12, "full": 24 },
    { "type": "calc", "score": 30, "full": 78 }
  ],
  "knowledge": [ { "point": "极限", "score": 6, "full": 18 } ],
  "wrongCount": 11,
  "note": "",
  "source": "page",
  "createdAt": "2026-11-30T16:00:00+08:00"
}
```

`kind` ∈ `diagnostic | phase | weekly | mock | mini`

### 6.7 `papers.jsonl`

```json
{
  "id": "p_20261130_math_weekly",
  "subject": "math",
  "kind": "weekly",
  "title": "高数 · 第 1 章周测",
  "range": { "chapters": ["函数、极限与连续"], "points": [] },
  "durationMin": 40,
  "fullScore": 150,
  "sections": [
    { "name": "一、单项选择", "items": [
      { "no": 1, "type": "choice", "stem": "…", "options": ["A …", "B …"],
        "answer": "B", "analysis": "…", "points": 4, "difficulty": 2,
        "knowledge": ["极限计算"], "source": { "kind": "self", "label": "自编" } }
    ] }
  ],
  "quality": { "pointsSatisfied": true, "answersComplete": true, "sourcesLabeled": true, "difficultyMix": { "basic": 0.5, "mid": 0.35, "hard": 0.15 } },
  "file": { "paper": "出卷/高数-第1章-周测-题目.pdf", "answer": "出卷/高数-第1章-周测-答案.pdf" },
  "status": "todo",
  "createdAt": "2026-11-30T20:00:00+08:00"
}
```

`source.kind` ∈ `real-exam | mock | textbook | self`；`self` 必须 `label: "自编"`。
`status` ∈ `todo | done | graded`

### 6.8 `words.jsonl`

```json
{
  "id": "w_0001",
  "word": "abandon",
  "phonetic": "/əˈbændən/",
  "pos": "v.",
  "meaning": "放弃；抛弃",
  "example": "He abandoned the plan.",
  "source": "reading-2026-11-28",
  "stage": 0,
  "nextAt": "2026-12-01",
  "stats": { "right": 0, "wrong": 0, "lastAt": null }
}
```

### 6.9 `plans.json`

```json
{
  "phases": [ { "id": 0, "weeks": [ { "week": 1, "start": "2026-11-23", "end": "2026-11-29",
    "tasks": [ { "id": "t1", "label": "高数计算 15 题", "subject": "math", "done": false } ] } ] } ],
  "adjustments": [
    { "at": "2026-12-05T21:00:00+08:00", "reason": "发烧停学 3 天", "before": "周任务 7 项", "after": "周任务 5 项，模考顺延一周" }
  ]
}
```

### 6.10 `cards.jsonl`（知识卡）

```json
{
  "id": "c_0007",
  "subject": "math",
  "point": "定积分换元",
  "title": "换元后别忘了改上下限",
  "body": "…思路、易错点、例题…",
  "fromMistake": ["m_20261128_003"],
  "fromChat": true,
  "createdAt": "2026-11-28T21:50:00+08:00"
}
```

### 6.11 `logs.jsonl`

```json
{ "date": "2026-11-30", "tier": "B", "minutes": { "math": 50, "cs": 40, "english": 30, "c": 0 },
  "episodes": { "math": 1, "cs": 1, "c": 0 }, "distractionCount": 4, "note": "" }
```

### 6.12 `resources.jsonl`

```json
{ "id": "r_0001", "title": "计算机应用基础教程（Win7+Office2010）", "subject": "cs",
  "file": "资料/计算机基础教材.pdf", "pages": 320, "summary": "…", "tags": ["教材"], "addedAt": "…" }
```

---

## 7. 指标与判定

| 指标 | 公式 | 显示位置 |
|---|---|---|
| 科目达成率 | 最近一次该科总分 ÷ 目标分 | 总览 |
| 题型达成率 | Σ该题型得分 ÷ Σ满分（可限阶段） | 测评报告、门槛 |
| 知识点达成率 | Σ该知识点得分 ÷ Σ满分 | 能力矩阵、错题详情 |
| 稳定性 | 最近 3 次达成率的标准差 | 测评页 |
| 投入产出 | 各科分钟占比 vs 达成率占比 | 总览（折叠） |
| 错题复发率 | 同知识点重复错题数 ÷ 该知识点错题数 | 错题页 |
| 复习负债 | 到期未复习的错题数 | 总览 |
| 阶段门槛 | profile.gates 逐条判定，全过才算通过 | 总览 |
| 预估分 | 各题型最近达成率 × 卷面分值，加总 | 测评页 |

**门槛不是提醒**：只做判定与展示。**复习到期不是提醒**：只在页面显示数量。

---

## 8. 业务流程

### 8.1 拍照归档（核心链路）

输入：手机照片 → 会话 → `study_import_images`
处理：读附件字节 → EXIF 自动转向 → 裁题区（可选）→ 长边 1200 + JPEG 75 → sha256 去重 → 写库 → 索引 `pending`
输出：落盘路径；随后识别回填
失败：HEIC 不支持 → 提示改 JPEG / 存原图标 `pending`；附件过期 → 标 `missing`

### 8.2 识别与校对（批改式）

不只转录文字，要按“批改作业”的方式做：图上已经标错的，和 AI 判出来没标但实际做错的，都要能发现。

1. agent `read_image` 读落盘文件
2. 逐题提取：题干、`studentAnswer`、图上标记（红叉 / 对勾 / 订正笔迹）
3. AI 独立解一遍，与 `studentAnswer` 比对
4. 生成 `verdict` 数组（字段见 §6.5）
5. 回显：“我读到你的答案是…；我算的结果是…”，逐题确认
6. 确认后才入库（`status=pending` → `done`）；`uncertain` 强制保留 L2 题图
7. 输出本页摘要：总题数 / 标记错 / AI 额外发现 / 待确认

**判定优先级**（不要和老师的红笔打架）

- 图上有红叉或订正 → `marked-wrong`（信标记）
- 图上无标记且 AI 算出不同 → `ai-wrong`
- 图上无标记且一致 → `correct`（默认不入库）
- 字迹或答案读不准 → `uncertain`

**范围**

- 客观题（选择 / 填空 / 计算 / 读程序）可全批
- 主观题（作文 / 简答 / 编程）只转录，标 `uncertain`
- 只批“有作答痕迹”的题；空白题按下面三条分

**空白题**（不算错题，但要分清原因）

| 情况 | 判据 | 处理 |
|---|---|---|
| `blank-unknown`（不会） | 夹在已做题中间空着，或整页只空少量 | 入库，`verdict=blank-unknown`、`subtype=unknown`，必须配完整解析与知识卡 |
| `blank-time`（没时间） | 卷子后部连续空白、整页完成度低 | 不入错题本，进“未完成”清单，单独计“时间缺口”，记 `subtype=time` |
| 整页没做（空白率 > 80%） | 整页基本空白 | 完全不入库 |

批改回显时把连续空白题合并成一组，给用户三选：不会 / 没时间 / 跳过，不逐题问；`subtype=skip` 记“跳过”。

**成本**

- 一页超过 20 题先问用户：全批，还是只批图上标错的
- 整页批改约为纯转录的 5–10 倍成本，默认只批有作答的题

**工具**

- `study_mistake_update` 增加 `verdict` / `gradedBy` / `studentAnswer`
- `study_grading_summary({ assessmentId? })` 返回本页批改统计

**统计口径**：错题率与空白率分开算；测评报告同时显示“做错 N 道 / 空白 M 道（不会 a · 没时间 b）”。

### 8.3 测评

页面录入各题型得分 → 自动汇总总分 → 写 `assessments.jsonl` → 更新达成率/门槛 → 若为周测/模考，同时关联 `papers`

### 8.4 周测（固定排期）

- 每周日 20:00 起，页面总览显示“本周周测待出”
- 出卷范围默认 `state.json` 中该科 `status != not-started` 的章节
- 用户点入口 → 复制一句提示词到剪贴板 → 到会话出卷
- **不推送**

### 8.5 出卷（整卷/章节/周测/专项/变式）

硬约束（校验不通过即拒收）：
1. 分值合计 = 150（专项/变式卷除外，按其声明分值）
2. 题号连续、无空题
3. 每题有答案 + 解析
4. 每题有来源标注；`self` 必须写“自编”
5. 难度配比基础 50% / 中档 35% / 难 15%
6. 与历史卷重复题 < 10%

软约束：优先近三年真题与优质模拟，附链接。

### 8.6 变式题

对一道错题生成 2–3 道同考点变式（改条件/数值/问法），标 `self`，挂回原题。

### 8.7 听写

- 只在页面播放，不判分
- 用户纸面书写，回来标“已听写/易错”
- 导出 Word 听写纸（A4，一页 20 词，带格子）

### 8.8 计划与调整

- 三层：阶段（固定）→ 周（每周重排下周）→ 日（每晚排明日）
- 容量按最近 14 天真实日均，不按理想
- 触发重排：连续 2 天未到 B 档 / 某科达成率 < 目标 60% / 用户口头原因
- 每次调整写 `plans.adjustments`，保留原因与前后对比

### 8.9 学习状态更新（会话 → 结构化）

- 用户口述 → agent 调 `study_state_update`，必须带 `raw`
- 有歧义先问一句
- 页面也可改，写同一条历史

### 8.10 知识卡与相似题

- 会话里讲过的解法 → `study_card_save`（按知识点）
- “我以前错过类似的吗” → `study_mistake_search`：
  - 匹配：知识点精确 + 题干字符 3-gram Jaccard 相似度
  - 返回 top 5 + 关联知识卡
- 页面搜索框用同一算法

### 8.11 资料

- 上传 PDF → `ops_read_pdf` 抽文本 → 摘要 + 知识点索引 → `study_resource_save`
- 只支持文字层 PDF；扫描件提示

---

## 9. 工程与交付

### 9.1 包结构

```
01-项目开发/dsh-study/
├── package.json          dsh.bundle.patch + dsh.client.inject
├── cordis.patch.yml      insert: id dsh-study, name dsh-study
├── index.js              host 入口：inject ['webServer','tools']，apply
├── client.js             client 入口：__ModuleLoader__.load + exports.apply
├── lib/
│   ├── store.js          索引读写、原子写
│   ├── library.js        图像处理、归档、去重
│   ├── metrics.js        达成率/门槛/相似度
│   ├── api.js            HTTP 路由
│   ├── templates/        内置档案模板（anhui-cs / kaoyan-generic / cet4 / final-exam）
│   └── tools.js          defineTool 集合
├── locale/               zh.json / en.json
└── docs/DETAIL.md
```

### 9.2 HTTP 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/status` | 总览（倒计时/阶段/达成率/门槛/到期） |
| GET/POST | `/profiles` | 档案列表 / 新建 / 切换 / 删除 |
| GET | `/templates` | 内置模板列表 |
| GET | `/state` · PUT `/state` | 学习状态 |
| GET/POST | `/mistakes` | 错题列表 / 手工新增 |
| POST | `/import` | 归档附件（attachmentId[] + subject） |
| POST | `/mistakes/:id/review` | 复习推进 |
| GET | `/mistakes/search?q=` | 相似题检索 |
| GET/POST | `/assessments` | 测评 |
| GET/POST | `/papers` | 试卷 |
| GET/POST | `/words` | 单词 |
| GET/PUT | `/plan` | 计划 |
| GET/POST | `/resources` | 资料 |
| GET | `/export` | 导出索引 + 文件清单 |

### 9.3 智能体工具

```
study_profile_list() / study_profile_create({ template, exam, subjects, libraryRoot })
study_profile_switch({ profileId })
study_status()
study_state_get() / study_state_update({ subject, chapter, status, episodes?, raw })
study_import_images({ subject, images: [{ attachmentId, mediaType }], point? })
study_mistake_update({ id, stem?, point?, type?, rightAnswer?, analysis?, confidence? })
study_mistake_search({ query?, point?, subject?, limit? })
study_assessment_add({ subject, kind, items, durationMin?, date? })
study_paper_save({ subject, kind, title, range, sections, file?, quality? })
study_card_save({ subject, point, title, body, fromMistake? })
study_word_add({ words: [{ word, phonetic?, meaning? }] })
study_resource_save({ title, subject, file, pages?, summary?, tags? })
study_plan_adjust({ reason, changes })
```

### 9.4 客户端插槽

- 主区整页：`slots.inject('main', () => slots.register({ name: 'main', key: 'dsh-study', label: () => 'dsh-study' }, View))`
- 若 `main` 不生效，降级依次尝试 `sidebar.right.pane.tab` → `conversation.view`
- 页面需响应式：窄屏单列（手机）

### 9.5 安装

1. 在 `01-项目开发/dsh-study/` 开发
2. `plugin_manager install_bundle`，target = `file:<你的工作区>/dsh-study`
3. 刷新 GUI，确认入口出现
4. 首次打开写入默认 `profile.json`，选库根目录

### 9.6 分期（内容全做，顺序如此）

| 阶段 | 内容 | 验收 |
|---|---|---|
| P0 | 最小页面 + 附件读取打通 | 页面能出现；能用 11-24 两张旧图读出字节 |
| P1 | 数据层 + 归档 + 错题页 + 状态 | 手机传图 → 说归档 → 30 秒入库；旋转照片方向正确；重复不重存 |
| P2 | 测评 + 出卷 + 试卷页 + 校验器 | 一套周测通过三道闸；录分后达成率变化 |
| P3 | 单词播放 + 计划 + 资料 + 知识卡 + 相似检索 + 老师预设 | 导出听写纸；相似题能召回历史错题 |
| P4 | 打包、DETAIL/图标、导出备份 | 卸载重装数据不丢 |
| P5 | 通用化：启动向导、模板库、多档案、档案切换、中英 locale、隐私（一键清空/导出） | 新建一个「考研」档案，不碰作者档案的数据 |

预算：约 **380–650 万 token**，净输出 12–18 万（v1.0 为 250–450 万；通用化增加向导、模板、多档案、i18n）。

### 9.7 验收标准（整体）

- 冷启动有页面，不白屏
- 重启 DSH 后数据、缩略图都在
- 手机上传 → 归档 → 入库 → 页面可见
- 旋转 90° 照片自动摆正
- 重复上传不产生第二个文件
- 周测卷三道校验全过，每题有答案与解析，来源可追溯
- 录一次测评，总览达成率立刻更新
- 说一句学习状态，页面进度条变化，且能查到原话
- 问“以前错过类似的吗”，返回至少 1 条历史错题或明确回答没有
- 新用户第一次打开：向导 3 步建好档案；不填目标分也能用（默认按满分 60%）
- 两个档案互不干扰：切换后总览的科目/目标分/库目录全部随之切换

---

## 10. 风险与未验证项

| # | 风险 | 处理 |
|---|---|---|
| 1 | 客户端插槽能否渲染（上次未验证） | P0 第一件事，不行就降级到其他槽 |
| 2 | Word/PDF 生成链路 | P2 打一次样张，排版不行就改 HTML 打印 |
| 3 | 识别质量（手写、公式） | 逐题回显 + 低置信留图 + 占位符，不猜 |
| 4 | HEIC 格式 | 提示改 JPEG；不能转则存原图标 pending |
| 5 | 附件过期 | 索引标 missing，提示重传 |
| 6 | 页面外写权限（edu、~/.dsh） | 插件宿主进程写入，不经 agent 沙箱 |
| 7 | 数学公式 LaTeX 转录 | 公式优先留图，文字照录；P1 后按实测调 |
| 8 | 模板覆盖面（考研/四六级/自考差异大） | 模板只给骨架，向导强制用户确认科目与满分；知识点树允许 AI 生成 |
| 9 | 知识点树按省/校差异 | 树带 `version` 与来源（模板/考纲导入/AI 生成），可替换不迁移历史 |
| 10 | 双语文案量大、易漏 | 先中英，文案集中在 `locale/*.json`，组件不写死中文 |

---

## 附录 A · 决策记录（不要再讨论）

1. 名字就是 `dsh-study`，不加中文副标题。
2. 会话做重活，插件管数据，插件不调模型。
3. 图片库放在用户选择的 `<库根>/{科目}/{年-月}/`，插件只写索引；作者默认指向 `Desktop/edu/错题集`。
4. 三层存储：L1 结构化数据 / L2 题图 1200px / L3 原图 7 天清理。
5. 不做推送提醒；周测固定周日晚，复习到期只在页面显示。
6. 听写只播放不判分，纸面书写，导出 Word 听写纸。
7. 出卷按范围（整卷/章节/周测/专项/变式），校验不过拒收。
8. 会话里做错的题自动进错题本（source: quiz）。
9. 学习状态可在会话口述更新，必须存原话。
10. 相似题检索 = 知识点精确 + 题干 3-gram 相似度。
11. **通用版**：考试类型、科目、满分、阶段、题型、门槛、知识点树全部可配置，不写死任何省份。
12. **多档案**：一台机器多份档案，按 `profileId` 隔离；切换不重启。
13. **首次启动向导**：模板只给初始值，用户必须确认科目与考试日；不填目标分按满分 60% 兜底。

## 附录 B · 未决问题

1. 公式转录的边界（全 LaTeX / 只留图）
2. Word 还是 PDF 作主格式（先 Word，打印更稳）
3. 识别置信度阈值（暂定 0.7）
4. 是否保留"只存数据不留图"的极简模式（暂不做）
5. 首批内置模板做哪些考试类型（专升本 / 考研 / 四六级 / 期末），其余靠用户自定义
6. 是否上插件市场：需要图标、DETAIL、隐私说明、版本号与升级策略

## 附录 C · 术语

- **达成率**：得分 ÷ 目标分
- **门槛**：进入下一阶段前必须满足的条件，只判定不提醒
- **复习到期**：间隔重复（1/3/7/15 天）到期的错题，只计数不推送
- **L2 题图**：裁过、压过的题目区域图，用于校对
- **知识卡**：按知识点沉淀的讲解卡，可被相似题检索关联
