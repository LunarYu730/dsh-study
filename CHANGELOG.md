# CHANGELOG

## 1.88.0 — 2026-12-05（整改包 T01–T21 主体落地：数据获取 / 题库质量 / 排版 / 导入 / 驾驶舱）

- **T01 Tavily 联网获取**：服务端 `lib/research.js`（先搜后取正文、重试/日预算/降级、Key 不进前端与日志）；资料页「资源获取」入口，真实检索/抓正文/存来源验证通过
- **T02 资料解析**：`lib/parse.js` + PyMuPDF/Windows OCR，支持 txt/md/csv/json/docx/pdf/图片；参考卷 PDF 5 页/14,412 字符、截图 OCR 验证
- **T03/T04 知识库与题目档案**：资料/题目增补 source/fingerprint/validation 字段；官方真题必须有机构/年份/标题/URL 或文件证据，否则降为 unknown；新增四项校验标志
- **T05 四级查重**：完全重复/近似文字/词面向量/跨试卷历史；入库只报告并进审核，不删除
- **T06/T07 独立核验与题库审查**：`lib/question-audit.js`（结构/来源/质量/C 编译）；427 题全量审计报告（通过 300 / 未通过 127，问题已定位）
- **T08/T09 蓝图与缺题声明**：四科难度参考分布、蓝图审计接口；严格模式提示“缺少 N 道符合考试蓝图的已审核题目”，不跨题型凑题
- **T10 三套排版模板**：真实考试（无答案、页脚页码）/日常训练/答案解析；内容与版式分离，可对已有卷重新导出
- **T11 导入中心升级**：文件选择/拖拽、上传解析预览、勾选导入、失败重试；路径粘贴降为高级；UTF-8 解码问题修复并复测通过
- **T12 测试隔离**：smoke-perf 真实库硬保护；每个用例独立 DSH_HOME
- **T14/T15/T17 学习驾驶舱**：`GET /dashboard`；今天页问候/连续天数/14 天活跃度/三卡/能力等级（无样本显示尚未评估）/优先任务去重与进度表达
- **T19 章节迁移与三级目录**：427 题补 chapter（421 映射，6 留未分章），备份保留；分组改为科目→章节→知识点
- **T20/T21 自适应与专注**：任务按考试临近程度/类型自适应排序；任务卡可直达专注模式并预填任务名
- **T16/T18 决定**：T16 保留弱点路线卡，不做真 AI 课程中心；T18 键盘/焦点/高分辨率留最终验收批次（本版未完成）
- **测试/构建**：`npm test` failed 0；client.js 442,427 B；版本 1.88.0 / build v1.88.0-2026-12-05
## 1.87.0 — 2026-12-04（收尾四项：浅色验收 + 字段白名单 + 模考评分 + 视觉增强）

- **浅色主题验收**：应用重启后浅色主题生效，补 5 张浅色页面截图（今天/题库/错题/打字/测评）；`doc/验收-v1.87-收尾四项.md` 记录对照要点
- **题库字段白名单**：`GET /questions?fields=list` 仅返回列表所需 15 个字段（实测响应 37,192 B，小于 compact 的 77,752 B，完整 219,352 B）；列表点开详情仍按 id 拉完整题
- **模考主观题人工评分**：交卷返回 `manualQuestions`（题号/题干/参考答案/解析/分值）；新增 `POST /mock/grade`，按 0..分值校验、保存 `manualScores`，总分 = 自动分 + 主观分，`graded` 落库并在结果页显示评分区
- **数据库题源**：`cs` 新增「数据库」知识点 25 题（choice 15 / judge 5 / fill 5，均带 MySQL 8.0 教材依据），题库总数 402 → 427
- **Uiverse 视觉增强**：Button（120ms 过渡/hover/active 下压/双层焦点环/primary 渐变）、Input（hover/focus 外发光/错误色联动）、Toast（入场动画/状态色条/三层阴影），同步更新 `doc/uiverse-ledger.md`
- **测试/构建**：`client.js` 27 片段 / 422,048 B；`smoke-perf`、`smoke-mock` 扩展通过；`npm test` 52 项 failed 0
- 宿主已重载 **v1.87.0**（build v1.87.0-2026-12-04）

## 1.86.0 — 2026-12-04（分组折叠跨刷新记忆 + 组头「收起其他」）

- **折叠状态持久化**：题库 / 错题列表 / 资料 / 知识卡的组折叠状态写入 localStorage（`dsh-study-collapsed-questions|mistakes|resources|cards`），刷新或重进页面后保持；仍按页签独立，不写服务端
- **组头「收起其他」**：每个组头新增小按钮，一键收起其他所有组、只展开当前组（题库精简/完整列、错题列表、资料、知识卡均支持）；与「全部收起/全部展开」「全选本组」并存，勾选与批量操作不受影响
- **测试/构建**：`client.js` 27 片段 / 413,999 B，构建一致性校验通过；`npm test` 52 项 failed 0
- 宿主已重载 **v1.86.0**（build v1.86.0-2026-12-04）

## 1.85.0 — 2026-12-04（分组列表一键全部收起/展开）

- **全局折叠开关**：分组视图下在「分组 / 平铺」旁新增按钮——只要有任一组展开就显示「全部收起」，全部收起后变为「全部展开」，点一次切换所有组；组头 `aria-expanded`、▾/▸、计数与「全选本组」行为不变
- **覆盖范围**：题库、错题「列表」视图、资料与知识卡（资料页一个开关同时收起两组列表；看板视图不受影响）
- **状态保持**：折叠状态仍为页内记忆（不跨刷新）；组收起/展开不影响已选题目与批量操作（标记可练习、标记停用、导出选中、删除选中）
- **测试/构建**：`client.js` 27 片段，构建一致性校验通过；`npm test` 52 项 failed 0
- 宿主已重载 **v1.85.0**（build v1.85.0-2026-12-04）

## 1.84.0 — 2026-12-04（阅读材料分段排版 + 题库/错题/资料目录式归类）

- **阅读材料分段**：新增 `scripts/migrate-paragraphs.mjs`（dry-run 默认，`--apply` 写盘并自动备份），把单段长文按句子切成 2–3 段（避免拆分小数/版本号），已迁移 10 篇材料、更新 50 道题与 40 处试卷快照；试卷预览改成分段 `<p>`（段首缩进 2 字、行高 1.85），Word 导出同样按段缩进并留段间距，阅读部分排版与真实卷面一致
- **目录式归类**：题库 / 错题（列表视图）/ 资料三个页面新增「科目 → 知识点」分组视图（默认），组头可折叠、带计数，按科目顺序 + 知识点中文排序，「未标注知识点」固定最后；题库组头支持「全选本组」；提供「分组 / 平铺」切换并记忆到 localStorage；行标题压缩为单行（80 字截断，代码题显示首行 + 提示），避免大段代码撑乱列表
- **测试/构建**：`client.js` 27 片段 / 408,359 B，`check-client-build` 一致；`npm test` 52 项 failed 0
- 宿主已重载 **v1.84.0**（build v1.84.0-2026-12-04）

## 1.83.0 — 2026-12-04（性能优化：gzip + 列表裁剪）

- **gzip**：`writeJson` 对 >2KB 的 JSON 响应协商压缩（`content-encoding: gzip` + 压缩后 `content-length` + `vary: Accept-Encoding`），≤2KB 与错误响应不压缩；`/questions` 原文 252KB → gzip 传输约 48KB（−85%）
- **试卷列表摘要**：`GET /papers?summary=1` 剔除 sections 快照（保留 hasSections 标记），响应 324KB → **16.7KB（−94.8%）**，gzip 后 2.1KB；新增 `GET /papers?id=` 返回完整卷（不存在 404），客户端列表改用 summary，录分/预览按需拉取
- **题库列表精简**：`GET /questions?compact=1` 剔除 passage/evidence/math/tech/code 原始字段（保留 quality 摘要与 hasPassage 标记），原文 −12.3%，gzip −18.4%；新增 `GET /questions?id=` 返回完整题，客户端编辑时按 id 拉取完整题再提交 diff
- **脚本/测试**：`scripts/perf-baseline.mjs` 改为手动协商 identity/gzip 并输出 bytes/gzipBytes/ratio；新增 `scripts/smoke-perf.mjs`（gzip 阈值/解压一致/summary/compact/单条接口/404/普通请求不变），`npm test` 52 项 failed 0，`scripts/acceptance.mjs` 22/22 PASS
- 宿主已重载 **v1.83.0**（build v1.83.0-2026-12-04）

## 1.82.0 — 2026-12-04（浅色/深色主题验收 + 性能基线，ROI-6）

- **主题验收**：Token 审计——`var(--hero-*)` 314 处、`var(--dsw-alias-*)` 27 处、hex 仅作 var 回退 146 处、独立语义强调色 23 处；未发现写死深色底/固定白字组件；浅色切换由宿主 `ui-theme.preference` 控制，需重启客户端生效（本次会话在宿主进程内，已还原 dark，附重启后逐页验收清单）
- **性能基线**：新增 `scripts/perf-baseline.mjs`（只读采样 20 次），结果见 `doc/验收-主题与性能-2026-12-04.md`：常规接口 p95 17–52ms，首屏 /health 冷启动 194ms 后 6–20ms；发现 `/questions?limit=200` 252KB、`/papers` 288KB 响应偏大，列为下一轮优化项
- 无功能变更；`npm test` 51 项全绿

## 1.81.0 — 2026-12-04（练习设置，ROI-5 下半）

- **练习设置**：新增 `GET/POST /practice/settings`，保存到 settings.json 的 `practice` 段（不覆盖 words/deck 等配置）：题型多选（填空/阅读理解/题组）、默认题量 1–50、来源科目多选、**只抽已审核题**（与正式组卷 `verified-only` 同一套闸门：审核通过 + 来源合规 + 质量通过）；非法值 400 `bad-practice-settings`
- **接入练习**：`startPractice` 缺省值取设置（kind/count/学科/onlyAudited）；只抽已审核时过滤后为空抛 400 `empty-practice-audited`，前端提示去设置里关闭
- **前端**：练习页工具条新增「练习设置」Modal（题型/题量/科目/只抽已审核 + 保存），挂载时读取一次默认值；开始练习自动带 `onlyAudited`
- **测试**：新增 `scripts/smoke-practice-settings.mjs`（默认值、保存回读、非法值、words 配置不丢、onlyAudited 严格 1 题 vs 关闭 2 题），`npm test` 51 项全绿
- 宿主已重载 **v1.81.0**（build v1.81.0-2026-12-04）

## 1.80.0 — 2026-12-04（模考严格模式，ROI-5 上半）

- **服务端**：新增 `POST /mock/start`（按试卷快照拍平题目，**不下发答案**，倒计时默认试卷时长或 120 分钟）、`POST /mock/submit`（客观题自动判分：choice 字母↔选项文本、judge 正确/错误/√×、fill/cloze 归一化与多答案任一对、read 文本比对；calc/proof/program/translation/writing/short 记「待人工」不计自动分）、`POST /mock/abandon`、`GET /mocks`（历史摘要）；会话写入 `mocks.jsonl`，重复交卷 409 `mock-closed`
- **客户端**：试卷页每行新增「模考」按钮；`MockExam` 全屏浮层——倒计时 mm:ss（到 0 自动交卷并锁定输入）、分组题面、choice/judge 单选、fill/cloze 输入、主观题 textarea；交卷后结果面板显示自动分/满分、对错数、错题（含正确答案与解析）、待人工清单，可「再考一次」或关闭；Esc/遮罩关闭会确认作废
- **测试**：新增 `scripts/smoke-mock.mjs`（答案不下发、满分/题量、全角容错、重复交卷 409、abandon、历史摘要、404/400 错误），`npm test` 50 项全绿
- **推送**：本机 DNS 污染导致 github.com 不可达，HANDOFF 记录临时解析方案（`http.sslBackend=schannel` + `http.curloptResolve=github.com:443:140.82.114.3`），本次推送已用该方式成功
- 宿主已重载 **v1.80.0**（build v1.80.0-2026-12-04）

## 1.79.0 — 2026-12-04（统一收件箱 P1 轻量版）

- **收件箱聚合接口**：新增 `GET /inbox`，只读聚合 5 类待处理：待确认错题、到期错题、今日词包、逾期计划任务、最近 7 天新增资料、未通过门槛（`status === '未达'`）；0 计数类别不返回，`samples` 各带最多 3 条摘要，返回 `total / empty / line`
- **收件箱页签**：侧栏「今日」组新增「收件箱」，卡片展示标题/说明/数量徽标/示例（错题题干、计划名、资料名），右侧按钮一键跳到对应页签处理；空态「收件箱清空」；命令面板新增 `nav:inbox`
- **只读承诺**：聚合过程不写 `settings.deck`（词包数量按到期+新词就地计算），smoke 断言 `config.json` 前后一致
- **测试**：新增 `scripts/smoke-inbox.mjs`（空档案 empty、5 类各 1 条、total 求和、samples、两次读一致），`npm test` 49 项
- 宿主已重载 **v1.79.0**（build v1.79.0-2026-12-04）

## 1.78.0 — 2026-12-04（导航折叠 + 页面切换状态保持，UI P0）

- **导航折叠**（仅宽屏 >980px 生效）：侧栏头部新增「收起/展开」按钮，折叠后侧栏 178px → 64px，页签变为首字徽标（今/总/推/冲/计/单/练/打/错/题/资/测/卷/设），保留 `title` 与 `aria-label` 完整名称；折叠状态写 `localStorage['dsh-study-nav-collapsed']`，刷新后保持；≤980px 顶部横向页签布局不受影响，折叠按钮自动隐藏
- **页面切换状态保持**：已访问的页签改为 keep-alive 挂载（外层 `display:none` 隐藏，最多保留 10 个、LRU 淘汰最久未用），子页面筛选/搜索/滚动位置在切走再切回后不再丢失；未访问的页签仍按需渲染（不预加载、不额外发请求）
- **滚动记忆**：每个页签切走时记录 `window.scrollY`（及布局容器 scrollTop），切回时双 `requestAnimationFrame` 恢复
- **无回归**：命令面板、详情浮层、导入中心、批量撤销 toast、窄屏响应式均保留原行为
- 验证：`npm run build:client` + `check-client-build` + `node --check client.js` 通过；48 项 smoke 全绿；桌面实测折叠/展开与页签切换（截图 `doc/screenshots/v1.78-nav-collapsed.png`）

## 1.77.0 — 2026-12-04（批量撤销 + 操作记录（UX13/UX18））

- **操作记录**：批量删除 / 批量标记 / 批量改生命周期成功后，把这次操作写进 `<档案目录>/operations.jsonl`：一条一个 JSON，含 `id`（`op_` + 时间戳）、`kind`、`action`、`status?`、`ids`、`at`、`before`（被操作行的完整快照）、`after`（`removed` / `changed` / `failed`）。记录写入失败只 `logger.warn`，不影响主操作
- **一键撤销**：
  - 题库 / 错题 / 资料「批量删除」：把 `before` 里的整行按 id 去重后追加回原 JSONL，保留原 id / version（不重算 hash）
  - 题库「批量改生命周期」：按快照恢复 `lifecycle`（`updatedAt` 记为撤销时间）；错题「批量标记已入库」：恢复原来的 `status` / `updatedAt`；资料批量标记 / 状态（若有记录）同样按快照恢复对应字段
  - 撤销成功后把该条记录标 `undone: true` + `undoneAt`；重复撤销报 400（`already-undone`），记录不存在报 404（`not-found`）
- **接口**：新增 `GET /operations?limit=20`（最近 limit 条倒序，字段 id / kind / action / status / count / at / undone）与 `POST /operations/undo { id }`；`batchRecords` 返回对象新增 `operationId`（有记录时）
- **页面**：
  - 题库：批量删除 / 改生命周期成功后弹带「撤销」按钮的成功 toast（9 秒内可点，点了调 `/operations/undo` 并刷新列表）；工具条新增「操作记录」按钮，Modal 列出最近 20 条（时间 / 对象 / 操作 / 数量 / 已撤销标记），未撤销的每条带「撤销」按钮，撤销后刷新弹层与题库列表
  - 错题页、资料页：批量操作成功后同样弹带「撤销」的 toast
- **测试**：新增 `scripts/smoke-undo.mjs` 并加入 `npm test`（3 条错题批量删除 → 1 条操作记录 → 撤销后按原 id / 内容恢复 → 记录标 undone → 再撤销报 already-undone、不存在报 not-found；2 道题批量停用 → 撤销后生命周期恢复原值）；`npm test` 全绿
- **测试稳定化**：组卷随机化后 `smoke-math-check` 偶发抽不到带推导步骤的题导致抖动，改为重试至抽到该题（最多 30 次），48 项 smoke 稳定全绿

## 1.76.0 — 2026-12-04（高数 / C 语言 / 计算机基础三科：蓝图对齐参考卷 + 题库补齐 + 三张模拟卷）

- **蓝图对齐参考卷**（精英专升本内部模拟卷）：
  - 高等数学：选择 12×4 + 填空 6×4 + 计算 5×10 + 综合 2×14 = 150 分（120 分钟，对齐钻石班《高数》模拟卷 1）
  - C 语言：单选 30×2 + 判断 10×1 + 填空 10×2 + 读程 8×5 + 编程 2×10 = 150 分（对齐《C 语言程序设计》考前模拟卷（一））
  - 计算机专业基础：单选 50×1 + 判断 20×1 + 填空 20×2 + 简答 4×10 = 150 分（对齐《计算机专业基础考前模拟试题第 1 套》题型分布，分值折算到 150）
- **题库补齐**：高数 +25 题（选择 12/填空 6/计算 5/证明 2，答案逐题数值复核）、C 语言 +60 题（单选 30/判断 10/填空 10/读程 8/编程 2，读程与编程用 gcc -std=c11 实测）、计算机基础 +94 题（单选 50/判断 20/填空 20/简答 4）；题库 223 → **402 题**
- **三张模拟卷生成**（缺口 0）：高等数学 25 题/150 分、C 语言 60 题/150 分、计算机专业基础 94 题/150 分，Word 已落 `出卷/`
- **修复**：`study_question_quality` 对无 `math` 元数据的计算/证明题报 `value is not lossless JSON`（补 `uncheckableSteps` 字段）
- **Uiverse 台账**：新增 `doc/uiverse-ledger.md`（Button/Input/Toast 三组件来源、许可、token 映射、维护流程；自研实现，未复制第三方代码）
- **参考卷订正**：计算机基础参考卷中「2014 TOP500 第一名」应为天河二号（原卷笔误天河一号）、「网络逻辑组成」应为资源子网（原卷两空均写通信子网），已在 analysis 注明
- 宿主已重载 **v1.76.0**（build v1.76.0-2026-12-04）；`npm test` 全绿

## 1.75.0 — 2026-12-03（英语组卷修复：长阅读 + 每份卷不重样）

- **英语蓝图对齐参考卷结构**（精英专升本《英语》考前模拟卷）：词汇语法 15×2、完形 10×2、阅读 20×2（4 篇×5 题）、翻译 6×5、写作 1×30，满分 150
- **组卷随机化**：同一题型题库大于题量时先随机打散再抽题；阅读/完形按整篇文章整组抽，同一篇文章只在一份卷里出现一次
- **跨卷不重样**：读取最近 6 张卷的文章使用情况，紧邻上一张卷权重 +4、上上张 +1，优先抽未用过/更久未用的文章；长文（≥150 词）优先于短文
- **内容补齐**：新增 8 篇 190–216 词英语长阅读（四天工作制、食物浪费、睡眠与记忆、小镇限塑令、手写笔记、志愿服务、图书馆、快时尚），每篇 5 题；新增 2 篇完形（成年人学外语、早晨惯例），每空 1 题共 20 题；题库 213 → 223 题
- **验证**：连续生成的两张英语卷（I/J）阅读题 0 重叠、完形文章不同；每张卷 4 篇阅读均为 193–216 词，全文只打印一次；旧短卷（100 词左右）已删除
- 宿主已重载 **v1.75.0**（build v1.75.0-2026-12-03）

## 1.74.0 — 2026-12-03（Phase 4-3：1024 / 768 响应式，Phase 4 收尾）

- **响应式布局**：
  - ≤1180px：侧栏收窄到 152px、内边距收紧、页签字号下调
  - ≤980px：侧栏改为**顶部横向页签条**（可横向滚动、分组标签隐藏），内容区占满宽度；详情浮层改为全屏覆盖
  - ≤900px：看板单列、Modal/Drawer 宽度收到 96vw
  - 表格仍走原有横向滚动容器，窄屏不挤压列
- 验证：窗口实测 **1024×776** 与 **800×776** 两档，页签、任务卡、筛选与按钮均可正常操作；截图 `doc/screenshots/phase4-responsive-1024.png`、`phase4-responsive-800.png`
- 宿主已重载 **v1.74.0**（build v1.74.0-2026-12-03）
- **Phase 4 全部完成**：批量（题库/错题/资料）+ 专注模式 + 响应式

## 1.73.0 — 2026-12-03（Phase 4-2：错题批量 + 专注模式）

- **错题批量**：错题页新增「选择」模式
  - 看板卡片 / 列表行出现勾选框，点击卡片即选中；吸顶操作条：标记已入库 / 导出选中（JSON）/ 删除选中（确认后连图片一起删）/ 取消
  - 服务端沿用 `POST /records/batch`（kind=mistakes，action=mark/export/delete），与题库/资料同一套语义
- **专注模式**（今天页「专注」）：全屏计时 + 单任务
  - 预设 15/25/45/60 分钟，可填这一轮做什么；开始后大号倒计时 + 进度条 + 暂停/继续/提前完成/重新开始
  - 计时结束或点「提前完成」自动记一条 `focus.complete` 学习事件（分钟数 + 任务名），进入最近记录
- 验证：`npm test` 全绿（新增 `smoke 专注模式`：事件落库、分钟数封顶 600、0 分钟报 bad-minutes）；桌面实测专注浮层与倒计时（24:55 运行态）；截图 `doc/screenshots/phase4-focus.png`
- 宿主已重载 **v1.73.0**（build v1.73.0-2026-12-03）
- 未完：1024/768 响应式（Phase 4 最后一项）

## 1.72.0 — 2026-12-03（Phase 4-1：批量操作）

- **批量操作**（题库 / 资料）：表格新增勾选列 + 全选，选中后出现**吸顶操作条**（表格上方固定，滚动时不丢失）
  - 题库：标记可练习 / 标记停用 / 导出选中（JSON 直接下载）/ 删除选中（删除前照例自动备份题库）
  - 资料：导出选中 / 删除选中
  - 单次最多 100 条；删除逐条执行，失败项单独计数，不影响其它项
- 服务端：`POST /records/batch`（kind=mistakes/questions/resources，action=delete/mark/status/export；错题批量标记已入库的接口已就绪，页面入口待接）
- 验证：`npm test` 全绿（新增 `smoke 批量操作`：批量停用 → 导出校验最新状态 → 批量删除后查不到 → 资料删除 → no-ids/bad-kind/bad-action/too-many 四个错误分支）；桌面实测勾选后吸顶条出现；截图 `doc/screenshots/phase4-batch-questions.png`
- 宿主已重载 **v1.72.0**（build v1.72.0-2026-12-03）
- 未完：错题页批量入口、专注模式、1024/768 响应式

## 1.71.0 — 2026-12-03（Phase 3-3：资料 → 练习，Phase 3 收尾）

- **资料→练习**（资料页每行「去练习」）：按资料关联知识点从题库抽题，自动登记一张「资料专项」试卷并直接开始题组练习
  - 题量默认 10（最多 30），按最新入库优先；练习页可续学、判分、回写
  - 资料没有关联知识点、题库没有对应知识点时给出明确提示（`no-points` / `not-enough`）
- 服务端：`POST /resources/practice`（复用 savePaper + startPractice，不新增数据结构）
- 验证：`npm test` 全绿（新增 `smoke 资料→练习`：两道同知识点题 → 生成 2 题练习 → 进行中会话 → 试卷标题校验 → 无知识点报错 → 缺 id 报错）；桌面实测资料行出现「去练习」按钮；截图 `doc/screenshots/phase3-resource-practice.png`
- 宿主已重载 **v1.71.0**（build v1.71.0-2026-12-03）
- **Phase 3 全部完成**：导入中心 + 测评补救 + 错题复测 + 资料→练习

## 1.70.0 — 2026-12-03（Phase 3-2：错题复测 + 测评补救）

- **错题复测**（错题页「复测」按钮）：按到期/遗忘优先抽 5 道已入库错题，一次一题
  - 先自己写答案 → 「看答案」展开参考答案与解析 → 自评「我答对了 / 没答对」
  - 答对走 `good` 推进复习轮次；答错走 `again` 降低稳定度、更早复习；结束时给出本轮正确率
- **测评补救**（测评页「按最薄弱点生成补救任务」）：取掌握度最低的知识点，生成两条今日计划任务（复习该点错题 + 专项练习），并记一条计划调整
  - 任务会出现在「今天」页与计划页；错题/题库数量一并回显
- 服务端：`POST /mistakes/retest/start`、`/mistakes/retest/grade`、`/assessments/remediate`
- 验证：`npm test` 全绿（新增 `smoke 复测/补救闭环`：抽题→答对推进→答错记录→补救任务入计划→空复测报 no-items）；桌面实测复测弹窗、答案展开、自评按钮；截图 `doc/screenshots/phase3-retest.png`
- 宿主已重载 **v1.70.0**（build v1.70.0-2026-12-03）
- 未完：资料→练习（Phase 3 最后一条闭环）

## 1.69.0 — 2026-12-03（Phase 3-1：导入中心）

- **导入中心**（顶栏「导入」/ 命令面板「导入中心（多文件）」/ `/dsh-study/api/import/*`）：
  - 粘贴文件绝对路径（一行一个），自动识别类型：资料（pdf/docx/md/ppt/xlsx/epub…）、词表（.txt / .zip / .zpk）、题目（.json/.csv）、错题图片（jpg/png/webp…）
  - **先预览**：逐项显示类型、大小/行数/可导入条数、重复条数、失败原因；可勾选要导入的项
  - **再导入**：批量执行，返回逐项结果与汇总；「只保留失败项重试」一键重提
  - 词表包（zip/zpk）走词库；题目走现有导入校验（重复/降级规则不变）；图片走归档去重；资料文件复制进库
- 服务端新增 `POST /import/preview`、`POST /import/apply`（适配器识别 + 预览/执行，单项失败不影响其它项）
- 验证：`npm test` 44 项 0 failed（新增 `smoke 导入中心（Phase 3）`：识别 3 类 + 坏路径报错 + 预览 dryRun + 实际导入并核对词/题/资料入库）；桌面实测导入弹窗与表单；截图 `doc/screenshots/phase3-import-center.png`
- 宿主已重载 **v1.69.0**（build v1.69.0-2026-12-03）
- 未完：三条闭环（测评补救 / 错题复测 / 资料→练习）

## 1.68.0 — 2026-12-03（Phase 2-2：稍后/跳过写回计划 + 渐进式表单）

- **「稍后 / 跳过」写回计划**：任务卡新增两个按钮
  - 稍后：追加一条「稍后：<任务>」今日计划任务，并记录计划调整（source=today）
  - 跳过：弹窗选原因（没时间 / 不会 / 不相关），写入计划调整；当天任务不再出现（`todaySkips` 按日记录），再次跳过不重复计数
- **渐进式表单**（今天页「快捷操作」）：测评 / 资料 / 错题，两步完成（1 填写 → 2 确认），失败保留输入；测评支持按题型填得分与满分，资料支持摘要/知识点/章节，错题支持一行一个图片路径
- **服务端**：新增 `POST /today/feedback`、`POST /mistakes/import`；`/today` 过滤当天已跳过任务并返回 `progress.skippedToday`
- **修复**：ProfileBar 在宿主重载窗口内加载失败后不再一直挂红条——失败 4 秒自动重试
- 验证：`npm test` 43 项 0 failed（新增 `smoke 今天稍后/跳过（Phase 2）`）；桌面实测跳过弹窗、记录测评两步表单、页面无残留错误条；截图 `doc/screenshots/phase2-skip-dialog.png`、`phase2-quickform.png`
- 宿主已重载 **v1.68.0**（build v1.68.0-2026-12-03）

## 1.67.0 — 2026-12-03（Phase 2-1：今天工作台 + `/today` 聚合）

- **新增默认首页「今天」**：页签列在「今日」组第一位并默认选中；一屏回答「现在做什么」
- **服务端 `/today` 聚合**（只读，复用 overview/todayTasks/loadPlan/listEvents）：日期/周几/D-N/阶段、3–5 张任务卡（含预计耗时、推荐理由、完成标准）、到期错题/单词、今日计划提醒、最近 3 条事件、1 条下一步建议、4 个快捷动作
- **任务卡操作**：「开始」直达对应页签，「稍后」跳计划；建议条与大按钮同样直达
- **顺手修复**：ProfileBar 在服务重启竞态后会残留一次「Failed to fetch」红条 → 成功加载时清空错误
- 验证：`npm test` 42 项 0 failed（新增 `smoke 今天聚合（Phase 2）`）；桌面实测默认落在「今天」，任务卡/待复习/计划提醒渲染正常，暗色可读；截图 `doc/screenshots/phase2-today.png`
- 宿主已重载 **v1.67.0**（build v1.67.0-2026-12-03）
- 未完：渐进式表单（测评/资料/错题）与「稍后/跳过」写回计划（Phase 2 剩余）

## 1.66.0 — 2026-12-03（Phase 1B-2：题库精简列 + 详情抽屉）

- **题库精简列**：11 列压到 5 列（题干 / 科目·知识点 / 状态 / 更新 / 操作）；状态列合并显示「内容审核 · 来源核验 · 质量」三个徽章，颜色走 token
- **详情抽屉**：点题干或「详情」打开右侧 Drawer（复用 1.65.0 基础件），展示完整题干/选项/答案/解析/来源说明/质量/生命周期，并把审核、生命周期、来源核验三个下拉和编辑/核验/校验/删除收进抽屉
- **可回退**：「显示完整列」一键回到原 11 列表格（原表逻辑与内联编辑完全保留），默认精简
- **验证**：npm test 41 项 0 failed；桌面实测题库默认精简、详情抽屉可开合、暗色可读；截图 doc/screenshots/phase1b-questions-compact.png、phase1b-questions-drawer.png
- 宿主已重载 **v1.66.0**；Phase 1B 全部完成

## 1.65.0 — 2026-12-03（Phase 1B-1：命令面板 + 全局搜索 + Modal/Drawer）

- **命令面板（C-01）**：`Ctrl/⌘+K` 或顶栏「⌘K 命令」打开；动作注册表（13 个页签 + 开始练习/添加错题/导入资料/记录测评/快捷键帮助）；最近使用存 localStorage；↑↓ 选择、Enter 执行、Esc 关闭；`isComposing` 期间不拦键（中文输入法回车不误触）；关闭后焦点回到原处
- **全局搜索（C-02）**：服务端新增 `GET /dsh-study/api/search?q=&types=&limit=`，聚合错题/题库/资料/知识点/试卷/单词，每类默认 5 条、上限 10，只回标题+摘要；单类失败不影响其它类；前端 250ms 防抖，组内显示搜索耗时
- **Modal / Drawer（C-04 基础件）**：`client-src/boot.js` 新增自研 `Modal`、`Drawer`（Esc 关闭、点遮罩关闭、role=dialog/aria-modal），供本阶段与后续题库抽屉复用；命令面板附「键盘快捷键」帮助弹层
- **验证**：`npm test` 40 项 0 failed（新增 `smoke 全局搜索聚合（1B）`：多类型合并/types 过滤/空查询/limit/无结果）；桌面实测：按钮与 Ctrl+K 均可打开，搜「计算机」返回错题 2 + 题库 5 + 资料 1（64ms），Enter 直达错题页并带搜索；截图 `doc/screenshots/phase1b-command-palette.png`
- 宿主已重载 **v1.65.0**（build `v1.65.0-2026-12-03`）
- 未完：题库精简列 + 详情抽屉（下一批）

## 1.64.1 — 2026-12-03（暗色模式对比度修复：白底白字 / 说明文字过暗）

- 修复 **主按钮白底白字**：宿主暗色下 `--dsw-alias-brand-primary` 是白色，`buttonPrimary` / `.dsh-ui-btn--primary` 写死 `#fff` 文字 → 新增 `--hero-on-primary`（取 `--dsw-alias-bg-base`），白底按钮自动变深色文字，浅色主题仍是白字
- 修复 **「今日任务」卡片白底白字**：`#fbfcfd / #eef1f5` 硬编码 → `--hero-surface` / `--hero-border`
- 修复 **「指标口径」说明几乎不可读**：引用了不存在的 `--hero-fg`，粗体回退到 `#11181C`；说明文字改用 `--hero-text` 78% 混合
- 新增语义 token：`--hero-on-primary` / `--hero-success` / `--hero-warn` / `--hero-danger`，映射宿主 `--dsw-alias-state-*`
- 全量替换 17 个视图的硬编码颜色：题目标签、测评门槛、试卷状态、练习反馈与选项、单词筛选、打字进度、快讯正文/链接、错题判定、裁图底色、设置提示、计划/冲刺边框
- 对比度：`legend` 改 80% 文本色、`muted` 0.8、`sub` 0.78；移除不存在的 `--dsw-bg` / `--dsw-border` 引用
- 验证：`npm test` 39 项 0 failed；桌面暗色逐页实测（总览/冲刺/计划/错题/题库/单词/练习/推荐/设置）无白底白字或不可读文本
- 宿主已重载 v1.64.1（build `v1.64.1-2026-12-03`）

## 1.64.0 — 2026-12-03（Phase 1A-2：设计系统组件 + 导航分组 + 暗色跟随宿主）

- **设计系统基础组件**（`client-src/boot.js`，无第三方 UI 依赖）：
  - `Button`：secondary / primary / danger / ghost + `loading`，键盘 focus-visible 统一
  - `Input`：统一 token、`:focus`、`aria-invalid` 错误态
  - `Toast`：`notify` / `dismissToast` / `ToastHost`（success / error / warn，2.6s 自动消失，可手动关）
  - 样式命名空间 `.dsh-ui-*`，`prefers-reduced-motion` 降级
- **导航分组**：13 个页签分 5 组（今日 / 学习 / 题目 / 测试 / 系统），保留方向键与 roving tabindex
- **设置页试点**：联网开关用 Button/Input；保存、导出备份结果同时给 Toast（成功/失败都有反馈）
- **暗色跟随宿主 Token**：`--hero-*` 映射 `--dsw-alias-*`；页签激活态、复选框、看板卡、详情遮罩、练习材料底色、试卷预览、快讯弹层等硬编码浅色全部改 token；根容器改为 token 渐变底
- **验证**：`npm test` 39 项 0 failed；`check-client-build` 一致；`node --check` 通过；桌面实测（暗色宿主）导航分组 / 卡片 / 表格 / 输入框无「半暗半亮」，截图 `doc/screenshots/phase1a2-dark.png`
- 宿主已重载 **v1.64.0**（build `v1.64.0-2026-12-03`，`/dsh-study/api/health` 校验）

## 1.63.0 — 2026-12-03（错题三按钮本地化 + 快讯本地弹层 + 帧率优化）

- **错题「讲透它 / 引导我 / 只出变式」不再跳 DSH 会话**，全部在本地面板展开：
  - 讲透它：判定/错因/知识点/步骤/知识卡完整讲解
  - 引导我：提示阶梯（提示 1/2/3），先定位再给方法，不直接抛答案
  - 只出变式：同科目同知识点的题库变式题列表（本地规则，不调模型）
  - 「AI 老师闭环」文案同步改为本地展开说明；保留「已掌握 / 仍需帮助」回写
- **热门快讯本地弹层**：点卡片在本地显示标题/来源/时间/图片/摘要/推荐理由，提供「打开原文」「留在本地」；卡片支持键盘 Enter/Space，原文链接不触发弹层
- **性能优化**：
  - 页签改为**只渲染当前页签**（隐藏页签不再常驻 DOM），减少重绘与图片解码
  - 移除侧栏与快讯来源徽标的 `backdrop-filter: blur()`（滚动时最贵的合成层）
  - 切页签会重新挂载页面并拉取数据（本地接口，毫秒级），换取明显更低的常驻开销
- 验证：`npm test` 39 项全绿；桌面实测引导/变式本地展开、快讯弹层正常；截图见 `audit/feedback-2026-12-03/`
- 宿主 v1.63.0 已重载

## 1.62.0 — 2026-12-03（全量验收 + 错题来源说明可编辑）

- **全量验收**：`npm test` 0 failed（39 项）；node --check、隐私审查、bench（658ms）通过；桌面 E2E 24/24 PASS，报告见 [audit/验收报告-2026-12-03.md](audit/验收报告-2026-12-03.md)
- 验收中发现并修复：错题「来源说明」原先不可编辑（E05 FAIL）——`updateMistake` 支持 `sourceNote`（只改说明，不允许伪造来源类型），详情面板新增「来源说明」展示/编辑
- 隔离档案 `e2e-accept-*` 验收后删除；author 163 题未变
- 测试：`npm test` 39 项全绿；client-src 一致性与隐私审查通过
- 宿主 v1.62.0 已重载

## 1.61.0 — 2026-12-03（P3-1 收尾：transfer 纯工具拆出，模块化完成）

- 新增 `lib/transfer.js`（76 行）：CSV 转义/解析（引号、逗号、换行）、题目/试卷表头、序列化、结构化字段清单
- `lib/service.js` 5494 → **5474 行**（P3-1 起点 6602 行，累计减少约 17%）
- P3-1 模块化收官：客户端 **20 个片段**（boot 17KB）；service 拆出 **8 个领域模块**：`schedule`（排程）、`service-files`（数据路径）、`question-quality`（质量校验）、`practice`（练习判分）、`words`（单词/查词）、`events`（事件）、`log`（脱敏）、`transfer`（导入导出 CSV 工具）；剩余为跨领域编排（组卷/资料/会话导入）
- 测试：`npm test` 39 项（35 执行 + 4 图片跳过）全绿；client-src 一致性与隐私审查通过
- 宿主 v1.61.0 已重载

## 1.60.0 — 2026-12-03（P3-5 性能基准 / 日志脱敏 / 隐私审查）

- 新增 `lib/log.js`：日志路径脱敏（Windows/POSIX 用户目录 → `…/文件名`）、错误堆栈截断 300 字；service/index/http 的 info/warn 全部接入
- 新增**离线模式**：设置页「隐私与联网」开关（`settings.network=false`）或环境变量 `DSH_STUDY_OFFLINE=1`；开启后快讯返回空、文章摘要只留标题、词表链接/公开页抓取直接报 `offline`；`health` 返回 `network` 状态
- 新增 `PRIVACY.md`：数据位置、联网点、离线模式、日志口径、检查命令
- 新增 `scripts/privacy-check.mjs`：静态扫描本机路径/遥测 SDK/意外外联/库代码 `console`/`.testdata` 忽略规则；`npm run privacy:check`
- 新增 `scripts/bench.mjs`：造 300 题/300 词/600 事件，测 listQuestions/eventSummary/listEvents/metricsSnapshot/listWords/overview；`npm run bench`，本次 233ms（单次最慢 132ms）
- 新增 `scripts/smoke-privacy.mjs`：脱敏、离线拒绝、联网设置、health.network 断言
- 测试：`npm test` **39 项**（35 执行 + 4 图片跳过）全绿；隐私静态审查 `ok: true`
- 宿主 v1.60.0 已重载

## 1.59.0 — 2026-12-03（P3-4 事件命名与运行指标）

- 新增 `lib/events.js`：事件目录 `EVENT_CATALOG`（17 个标准动作 + 分类/中文名）、`domain.verb` 命名校验、别名归一（review → review.complete、practice.finish → practice.complete 等）
- `recordEvent` 拒绝空 action（missing-action）与非法命名（bad-action）；未登记但格式合法的动作仍可写入，指标里单列 `unknownActions`
- `eventSummary` 增强：按分类 `byCategory`、Top 动作 `topActions`、按天、`lastAt`、`unknownActions`
- 新增 `GET /metrics` 与 `study_metrics` 工具（共 **54** 工具）：近 N 天事件 + 题库/错题/单词/试卷/测评/练习规模与状态
- 设置页新增「运行指标」：事件数/分类、题库可组卷数、错题/单词/练习规模、未登记事件名（黄色提示）
- `listEvents` 支持按 `category` 过滤；`study_events` 工具返回分类/Top/未知动作
- 测试：新增 `scripts/smoke-metrics.mjs`（命名校验/别名/未知动作/分类/按天/指标快照）；`npm test` 37 项（33 执行 + 4 图片跳过）全绿
- 宿主 v1.59.0 已重载

## 1.58.0 — 2026-12-03（P3-3：统一加载/空态/错误组件 + 键盘可访问性）

- 新增共享组件：`LoadingBlock`（role=status + aria-live + 旋转指示）、`EmptyBlock`（空态标题/提示/操作）、`ErrorBlock`（role=alert + 重试按钮）
- 应用到总览、练习、题库、单词与 StudyPage：加载中不再空白，错误统一显示并可一键重试，空态提示更明确
- 页签无障碍：`role=tablist/tab/tabpanel`、`aria-selected`/`aria-controls`/`aria-labelledby`、roving `tabIndex`；支持 ArrowUp/Down/Left/Right、Home、End 键盘切换并移动焦点
- 全局 `:focus-visible` 焦点样式（按钮/链接/输入/选择/文本域），键盘操作可见焦点；新增加载旋转 `@keyframes`
- 测试：`npm test` 36 项全绿（client 构建一致性通过）；宿主 v1.58.0 已重载

## 1.57.0 — 2026-12-03（P3-1：单词/查词纯工具拆成领域模块）

- 新增 `lib/words.js`（39 行）：复习模式常量（拼写/听写/例句/选择）、拼写答案归一化、生词本词形归一化、上下文去重与 300 字截断
- `lib/service.js` 5494 → **5463 行**：词表/生词本读写与事件保留在 service，纯规则改从模块导入
- 模块被单词判分、上下文查词、词汇回收共用，避免三处重复归一化逻辑
- 测试：`npm test` 36 项全绿（单词多模式/查词回收回归通过）；宿主 v1.57.0 已重载

## 1.56.0 — 2026-12-03（P3-1：练习纯逻辑拆成独立领域模块）

- 新增 `lib/practice.js`（111 行）：练习题目快照/脱敏（作答前不返回答案/解析）、洗牌、答案归一化、选项字母映射、本地判分（选项/文本/数值等价）、会话摘要与开始提示语
- `lib/service.js` 5596 → **5494 行**：练习会话文件读写与事件保留在 service，判分/摘要改从模块导入（含 `PRACTICE_KINDS`）
- 模块复用 `question-quality.js` 的 `parseMathNumber`/`sameMathValue`，避免重复实现数值等价
- 测试：`npm test` 36 项全绿（练习判分/续学/阅读/题组回归通过）；宿主 v1.56.0 已重载

## 1.55.0 — 2026-12-03（P3-1：题库质量校验拆成独立领域模块）

- 新增 `lib/question-quality.js`（949 行）：来源/审核/证据/rubric 形状、数学独立数值校验、计算机版本绑定、C 语言编译环境与静态风险、英语阅读/完形证据闸门、`questionShape` / `evaluateQuestionQuality` / 质量汇总
- `lib/service.js` 从 6532 → 5596 行：删除本地质量校验实现，改为导入该模块（含 `SOURCE_TYPES`/`SOURCE_VERIFY_STATUS`/`inferSourceType`）
- 纯逻辑模块不碰文件读写，质量校验只处理题目对象（文章映射/题集由调用方传入）
- 测试：`npm test` 36 项全绿（重跑全部 smoke 回归）；宿主 v1.55.0 已重载

## 1.54.0 — 2026-12-03（P3-1：service.js 抽出排程与文件路径两个领域模块）

- 新增 `lib/schedule.js`：单词阶段（1/3/7/15/30 天）、FSRS 简化排程 `scheduleReview`、日期分组 `mmddOf`、每日词包配置 `wordConfig`
- 新增 `lib/service-files.js`：17 个档案数据文件路径（错题/状态/测评/试卷/练习/单词/生词本/词库/资料/卡片/推荐反馈/冲刺/题库/题史/文章/事件/计划）
- `lib/service.js` 导入这两个模块，删除本地重复定义（6602 → 6532 行）；行为不变
- 测试：`npm test` 36 项全绿；宿主 v1.54.0 重载

## 1.53.0 — 2026-12-03（P3-1：错题组件与 StudyPage 拆出，boot 降至 17KB）

- 再把 8 个组件/页面拆入 `client-src/parts/`：`CropImg`、`reviewText`、`MistakeRow`、`CropPicker`、`DetailPanel`、`ProfileBar`、`StudyPage`、`PanelIcon`
- 片段总数 **20 个**；`client-src/boot.js` 从 71KB 降到 **17KB**，只剩共享工具（api/fmtTime/confirmThen）、常量与样式、SectionTitle/PageHeader、图片/发音辅助、注册逻辑
- 构建修正：保留 boot 的文件尾换行状态，并处理最后一个片段在文件末尾时多出的空行，拆分前后 `client.js` 仍**逐字节一致**（255,724 字节）
- 测试：`npm test` 36 项全绿（client-src 一致性断言继续生效）

## 1.52.0 — 2026-12-03（P3-1：12 个页签全部拆出 boot）

- 页面源继续拆分：`总览/测评/试卷/计划/单词/冲刺/推荐/打字/题库/资料/设置` 共 11 个页签移入 `client-src/parts/`，加上此前的「练习」共 **12 个片段**
- `client-src/boot.js` 从 ~255KB 降到 **71KB**（只留共享外壳、错题详情/裁题组件、SectionTitle/PageHeader、ProfileBar、StudyPage、注册逻辑）；parts 合计 ~185KB
- 构建规则改为「整行标记替换」：`// [[PART:name]]` 行被 part 文件全文替换，拆分前后 `client.js` **逐字节一致**（255,724 字节）；替换改用函数形式，修掉片段里 `$&` 被 String.replace 当作替换模式的问题
- 测试：`npm test` 36 项全绿；client-src 一致性检查继续生效
- 说明：DSH ModuleLoader 不支持相对 require，片段共享同一 factory 作用域，按标记顺序注入

## 1.51.0 — 2026-12-03（P3-1 第一步：client 构建管线 + 练习页拆分）

- 新增页面源目录 `client-src/`：`boot.js`（模板）+ `parts/*.js`（同作用域片段），构建生成 `client.js`
- 首个拆分：「练习」页（`PracticeTab` + 查词/生词本，约 348 行）移入 `client-src/parts/practice.js`
- 新增 `npm run build:client` 与 `scripts/check-client-build.mjs`；`npm test` 会校验 `client.js` 与源一致（防止只改片段不重新构建）
- 生成结果行为不变：对照拆分前 `client.js`，除文件头注释外正文逐行一致（0 diff）
- 说明：DSH 浏览器 ModuleLoader 不支持相对路径 require，故采用「模板 + 片段拼接」而不是普通 ESM 拆分
- 测试：新增 client-src 一致性用例；`npm test` 36 项（32 执行 + 4 图片用例按设计跳过）全绿

## 1.50.0 — 2026-12-03（P3-2 题目/试卷 JSON/CSV 导入导出）

- 题库新增 **导出 JSON / 导出 CSV**：保留来源/审核/rubric/数学/计算机/C 语言/阅读证据等字段；文件落到 `<库根>/导出/`，页面直接打开下载
- 题库新增 **导入 JSON/CSV**：先预演（解析/去重/错误行/官方真题降级），确认后才写入；逐题走服务端校验，内容审核与来源核验一律重置，官方真题降级为来源待核实
- 试卷页新增 **导出试卷 JSON / CSV**（JSON 含题面快照，CSV 为试卷清单）
- CSV 带 UTF-8 BOM，支持引号/逗号/换行转义；结构化字段（options/evidence/rubric/math/tech/code）以 JSON 文本保存
- 接口：`GET /export/questions`、`GET /export/papers`、`POST /import/questions`；工具 `study_questions_export` / `study_questions_import` / `study_papers_export`（共 **53** 工具）
- 测试：新增 `scripts/smoke-transfer.mjs`（JSON/CSV 导出字段、预演不写入、去重/错误行/官方降级、审核重置、CSV 带引号导入、试卷导出）；`npm test` 35 项（31 执行 + 4 图片用例按设计跳过）全绿

## 1.49.0 — 2026-12-03（P2-6 LWT 风格上下文查词与词汇回收）

- 阅读理解文章改为**可点词**：点单词即查义（LWT 风格），自动带上所在句子与文章 id
- 新增 **上下文生词本**（`lexicon.jsonl`）：
  - 查词先查生词本 → 词库 → 今日词本，返回释义/音标/来源/是否已在词本
  - 生词状态：`new` 生词 / `learning` 在学 / `known` 已会；可补释义/音标
  - 记录查词次数与最多 5 条上下文（同句去重），默认点词即记录
- **词汇回收**：把「生词/在学」词回收进今日词本（已会不回收、已在词本跳过），回收后进入拼写/听写复习；支持一次回收或单词回收
- 练习页新增「上下文生词本」列表：状态计数、释义、上下文、单词回收、批量回收 10 个
- 接口：`GET /lexicon`、`POST /lexicon/lookup`、`POST /lexicon/mark`、`POST /lexicon/recycle`；新增工具 `study_word_lookup` / `study_word_mark` / `study_word_recycle`（共 **50** 工具）
- 测试：新增 `scripts/smoke-lexicon.mjs`（词库/今日词本查义、remember 上下文去重、状态标记、已会不回收、已在词本跳过、单词回收、事件留痕）；`npm test` 34 项（30 执行 + 4 图片用例按设计跳过）全绿

## 1.48.0 — 2026-12-03（P2-5 互动练习：填空/阅读/题组）

- 新增「练习」页签：互动练习会话（本地判分，不调模型），支持 3 种交互：
  - **填空题**：输入答案，归一化比较 + 数值等价（如 10 与 10.0、1/2 与 0.5）
  - **阅读理解**：题干随文章展示，选项可点字母或原文作答
  - **题组**：从试卷快照按题序练习
- 作答前**不返回答案/解析**；提交后返回对错、参考答案、解析；完成后给出正确率
- **完成记录**：每答一题写 `practice.answer` 学习事件，完成写 `practice.complete`（正确/总题数/百分比）；练习记录列表可回看
- **续学**：同类型未完成练习再次开始自动续上（返回原会话与当前题号），页面顶部「继续上次练习」
- 新增接口：`GET /practice`、`POST /practice/start`、`POST /practice/answer`；新增工具 `study_practice_start` / `study_practice_answer` / `study_practice_status`（共 47 工具）
- 数据：`practice.jsonl` 会话快照（题目内容快照，题库编辑不影响已开始的练习）
- 测试：新增 `scripts/smoke-practice.mjs`（填空判分/续学/阅读文章与字母作答/题组/完成事件/空题库报错）；`npm test` 33 项（29 执行 + 4 图片用例按设计跳过）全绿

## 1.47.0 — 2026-12-03（P2-4 C 语言代码题环境与测试用例）

- C 语言代码题（读程序/编程/补全/改错，或题干含代码）新增 **code** 元数据：
  - `standard`（C89/C99/C11…）、`compiler`（GCC 13.2 / MSVC 19.40…）、`platform`（Linux x86-64 / Windows 10 x64）
  - `inputs: [{ stdin?, expected, note? }]` 测试用例（输入 → 期望输出）
- 静态风险扫描（**只读文本，绝不编译/执行题目代码**）：
  - 阻断：`gets()`（C11 移除）、`fflush(stdin)`、`i=i++` 类未定义行为、常量除零
  - 提示：`strcpy/strcat/sprintf` 不检查边界、`scanf("%s")` 未限宽、`void main`
- 缺 code 环境（老题）→ 提示「通过 · 待补」，不阻断；环境字段不全/无测试用例 → 提示
- 未过静态校验 → 拒绝标「已审核」（`code-quality`），不产生「可正式组卷」
- 题库「质量」列显示「C99 · GCC 13.2 · 用例 2」（悬停完整环境与用例）；编辑表单新增 code JSON
- 试卷预览/Word 打印「编译环境：标准 C99 · GCC 13.2 · Linux x86-64」与「测试用例：1) 输入 3 → 期望输出 6」
- `study_question_add/edit` 支持 `code`；`study_question_quality` 与 `/questions/quality` 返回 `code`/`codeText`
- 测试：新增 `scripts/smoke-c-code.mjs`（合规/缺环境/gets/除零/未定义行为/不安全库/环境不全/接口/预览/编辑清空）；`npm test` 32 项（28 执行 + 4 图片用例按设计跳过）全绿
- 存量数据：17 道 C 代码/含代码片段题暂无 code 元数据，质量列标「通过 · 待补」，不阻断组卷

## 1.46.0 — 2026-12-03（P2-3 计算机版本敏感知识）

- 计算机题新增 **tech** 绑定：`{ product, version, basis, asOf? }`（适用产品/系统、版本/标准号、知识点依据、依据日期）
- 服务端检查版本敏感题：
  - 题干明确写到具体版本/标准（Excel 2016 / Windows 10 / HTTP/1.1 / UTF-8 / IPv4 / NTFS…）但未绑定 tech → **阻断**标已审核（`tech-quality`），不能进入可正式组卷
  - 只提到平台/协议（Windows / TCP\/IP）→ 提示「建议绑定适用版本与知识点依据」（不阻断）
  - 绑定后缺依据/版本/产品 → 提示；依据日期超过 2 年 → 提示「可能过时」
- 题库「质量」列显示「适用 Excel 2016 · 依据…」（悬停看完整依据与截至日期）；编辑表单新增计算机适用版本/依据 JSON 输入
- 试卷预览/Word 打印「适用版本/依据：适用 Excel 2016 · 依据《大学计算机基础》第 4 章…」
- `study_question_add` / `study_question_edit` 支持 `tech`；`study_question_quality` 与 `/questions/quality` 返回 `tech` / `techText`
- 测试：新增 `scripts/smoke-tech-binding.mjs`（明确版本未绑定阻断、完整绑定放行、平台提示、过旧提示、空 tech 忽略、质量接口、预览、编辑/清空）；`npm test` 31 项（27 执行 + 4 图片用例按设计跳过）全绿
- 存量数据：4 道涉及 Windows/TCP\/IP 的计算机题标「通过 · 待补」（不阻断组卷），补录版本/依据后展示

## 1.45.0 — 2026-12-03（P2-2 数学推导/参数化题独立校验）

- 数学计算/证明/填空题新增 **独立校验元数据** `math`：
  - `answerExpr`（标准答案表达式，支持 + - * / ^、括号、隐式乘 2x、pi/e、sqrt/ln/log/exp/sin/cos/tan）
  - `samples: [{ x, expected }]` 抽样点，可带参数（如 `{x:1, a:2, expected:3}`）支持参数化题
  - `domain: { min, max, exclude? }` 定义域与排除点；`steps: [string]` 推导步骤
- 本地校验（不联网、不调模型）：抽样点代入对比、答案数值与表达式一致性、未定义点（除零/负数开方/非正对数）、定义域外抽样、端点未抽样提示；推导步骤中「左边=右边」的等式在抽样点数值复核
- 未通过 → `reviewQuestion` 拒绝标「已审核」（`math-quality`），不产生「可正式组卷」；缺 math 元数据是提示级「通过 · 待补」，不阻断
- 题库「质量」列显示「抽样 3/3」（悬停含推导复核步数）；编辑表单新增数学独立校验 JSON 输入；试卷预览/Word 打印「推导步骤：1) …」
- `study_question_add` / `study_question_edit` 支持 `math`；`study_question_quality` 与 `/questions/quality` 返回抽样统计
- 测试：新增 `scripts/smoke-math-check.mjs`（合规/参数化/抽样不一致/未定义与排除点/边界提示/推导等式/答案一致性/缺元数据/预览步骤/编辑清空）；`npm test` 30 项（26 执行 + 4 图片用例按设计跳过）全绿
- 存量数据：12 道数学计算/证明/填空题缺 math 元数据，质量列标「通过 · 待补」，补录后做独立校验（不阻断组卷）

## 1.44.0 — 2026-12-03（P2-1b 写作/翻译评分 rubric）

- 题库新增 **rubric** 字段（`[{ point, points, detail? }]`，最多 12 个评分点，分值支持 .5）：
  - `study_question_add` / `study_question_edit` / `POST /questions/edit` 都可登记；编辑 rubric 生成新版本并重置内容审核
  - 题库页每行显示「rubric 15 分 · 3 点」（悬停看评分点与说明）；编辑表单新增「评分点|分值|说明」逐行编辑
  - 试卷预览与 Word 在参考答案/解析后按题打印「评分 rubric（合计 N 分）：内容切题 6 分…」，批改时可按点给分
- 写作/翻译质量提示（提示级，不阻断 eligible）：缺 rubric、rubric 合计与题目分值不一致、评分点少于 2 个都会在「质量」列标「通过 · 待补」并给出原因
- `study_question_quality` 与 `/questions/quality` 返回 `rubric` / `rubricTotal` / `warnings`
- 测试：新增 `scripts/smoke-rubric.mjs`（登记/别名容错/编辑版本/清空、缺 rubric 提示、分值不一致、试卷预览 rubric）；`npm test` 29 项（25 执行 + 4 图片用例按设计跳过）全绿
- 存量数据：8 道英语写作/翻译题暂无 rubric，质量列显示「通过 · 待补」，补录后按点展示（不阻断组卷）

## 1.43.0 — 2026-12-03（P2-1a 英语阅读/完形质量闸门）

- 题库新增**英语题型质量闸门**：
  - 阅读：文章（passageId）必须存在、证据段落真实存在、引用句就在第 N 段、答案/解析齐全；选项有重复或答案不唯一也拦
  - 完形：文章用 `{{1}}…{{n}}` 标空位，空位完整、一空一题、答案唯一（选项里唯一匹配 / 单一词）、解析齐全，缺空与重复空位都会报
- 未过闸门：`reviewQuestion` 拒绝标「已审核」；`questionLifecycle` 不产生「可正式组卷」；`verified-only` 组卷把「已审核但质量未过」的历史题单独计入 `qualityBlockedCount` 并提示
- 题库页新增「质量」列（通过 / 待修 N，悬停看原因）+「校验」按钮，生命周期徽标提示质量拦截；新增 `POST /questions/quality` 与 `study_question_quality` 工具（共 44 工具）
- 完形题入库：`study_passage_add` 正文用 `{{1}}…{{n}}` 标空位，`study_question_add` 用 `passageId + blank` 一空一题（自动带上文章正文）；完形题不要求 evidence
- 测试：新增 `scripts/smoke-english-quality.mjs`（阅读证据段落/引用句/缺解析、完形完整性/重复空位/缺解析、历史已审核题拦截）；`npm test` 28 项（24 执行 + 4 项图片用例按设计跳过）全绿
- 真实题库回归：163 题不变、生命周期仍全 practice；20 道英语阅读全部通过质量校验


## 1.42.0 — 2026-12-02（P2-7 资料页码/段落证据）

- 资料登记新增「页码 / 段落 / 原句摘录」，溯源结果返回并展示（命中：关联知识点 · 第 12 页 · 第 3 段 · 「正数三码相同…」）
- 资料溯源卡片与错题「查资料」都可看到页码/段落/摘录，支撑知识卡回链原资料位置
- smoke-resource-trace 增加页码/段落/摘录断言；npm test 26 用例全绿


## 1.41.0 — 2026-12-02（P1 收尾：总览掌握度趋势 + 计划调整预览确认）

- 总览新增「掌握度与证据」：最近 6 次测评达成率条形趋势（按目标分），掌握度最低 5 个知识点列出掌握度/等级/证据 id/最近日期；无测评显示空态
- 计划自适应建议改「预览后确认」：点「加入计划」先显示新增任务+理由，确认后才写入计划，取消不改动
- /overview 新增 masteryTrend、weakestPoints 字段
- npm test 26 用例全绿；live 验证 overview 返回 weakestPoints（4 个薄弱点含证据）


## 1.40.0 — 2026-12-02（P0-6 题库生命周期状态 + 选择题选项优化）

- 题库新增**生命周期**：可练习 practice / 待审核 pending / 可正式组卷 eligible / 停用 disabled
  - `eligible` 只能由「内容已审核 + 来源合规（官方真题需来源已核验）」自动产生，**不能手工升高**
  - 手工只可设 practice / pending / disabled（`POST /questions/lifecycle`，新工具 `study_question_status`，共 43 工具）
  - 组卷资格：正式卷（verified-only）只抽 eligible；练习卷（warn）排除 disabled 并统计 disabledCount
- 题库页新增「生命周期」列（彩色徽标 + 状态下拉）；`/questions` 返回 `lifecycle` 与 `lifecycleCounts`
- 选择题选项优化：释义精简为前 2 个义项（≤60 字）并按题目序号轮换顺序，避免答案永远排第一
- 新增 scripts/smoke-lifecycle.mjs（默认练习/停用/待审核/审核后 eligible/组卷过滤/手工不可升/事件），npm test 共 26 用例
- 桌面实测：题库页 v1.40.0「生命周期」列显示「可练习」+ 可选 可练习/待审核/停用；真实 163 题全部 practice（未审核）

## 1.39.0 — 2026-12-02（单词：今日词本与词库分离 + 选择题修正）

- **今日词本只放你自己录入的词**：取消「从词库取 20 个进今日词本」，今日词本不再被导入的大词表污染
- 多模式练习新增 **练习来源** 切换：「今日词本（自输入）」/「词库（导入）」，两边分开练习
- 词库可直接练习（不写入今日词本）：`checkWord` 支持词库行（b_ 前缀），成绩写回词库统计与复习阶段
- 修正选择题：**显示英文单词 + 音标 + 播放**，再让选中文释义（之前只显示四个释义，无法判断在考哪个词）
- 已清理：此前误入今日词本的 20 个词库词已移除并恢复词库未取状态（今日词本现只有自输入的 note / teenager）
- 新增 `GET /words/bank?limit=` 返回词库条目；npm test 25 用例（smoke-word-pack 增词库直练断言）
- 桌面实测：词库来源 + 选择模式显示「dictation /dɪkˈteɪʃn/ 播放 + 四个释义选项」

## 1.38.0 — 2026-12-02（单词词书包导入：zip / 百词斩 zpk）

- 词库导入支持 **.zip 词表包** 与 **百词斩 .zpk 词书备份**（ZPAK0300）：
  - zpk 词卡解析：头部之后的两段明文 JSON（词条 + 详细释义），提取单词、中文释义、音标、例句与译句
  - zip 惰性读取：只解析中央目录并按需解压条目（前缀解压），902MB / 4057 条目的官方词书包实测 **29.7 秒**导入
  - zip 内的 txt/csv/json 词表与 zpk 词卡可混合；统一去重、过滤非法词
- `study_word_import_file` 与「导入词库」路径均支持 .zip/.zpk（大词表包进「词库」，再用「取 20 个进今日词本」）
- 词库行保留音标/例句；取词进今日词本时带音标
- 新增 scripts/smoke-word-pack.mjs（zip+txt+zpk 混合、单 zpk、去重、取词带音标、空包报错），npm test 共 25 用例
- 实测：导入 `百词斩-专升本词汇大全-408.zip`（902MB）→ 词库 **3986 词**（跳过 5），取 20 词进今日词本成功

## 1.37.0 — 2026-12-02（P1-9 AI 老师三模式闭环）

- 会话提示词增强（`GET /session/prompt` 可预览）：错题上下文（题干/作答/正确答案/解析/知识点/错因中文）+ **本地提示阶梯** + 题库同知识点变式参考 + 模式说明 + **闭环要求**
  - 讲透：是什么 → 为什么错 → 怎么做 → 易错点，最后给 2 道变式
  - 引导：一次一个问题、最多三级提示、不直接给答案
  - 只出变式：3 道变式、先不给答案、逐题批改
- 新增 `GET /tutor/status?id=`、`POST /tutor/feedback`：已掌握 → 复习 +1，仍需帮助 → 回到第 1 轮；写 StudyEvent `tutor.open` / `tutor.result`
- 错题详情新增「AI 老师闭环」行：显示上次模式/时间/结果 + 「已掌握 / 仍需帮助」回写按钮
- 新增 scripts/smoke-tutor.mjs（三模式提示词完整性/回写推进与重置/事件/导师记录/校验），npm test 共 24 用例
- 桌面实测：错题详情 v1.37.0 显示「AI 老师闭环 · 还没用过…」+ 两个回写按钮

## 1.36.0 — 2026-12-02（P1-8 资料溯源）

- 资料登记新增**关联知识点**（最多 20 个，去重去空白）与**章节**字段；列表展示知识点标签与章节
- 新增 `GET /resources/trace?point=&subject=`：按知识点/关键词反查资料，返回**命中字段**（关联知识点 / 部分匹配 / 章节 / 标题 / 摘要 / 标签）、章节、**摘要片段**与文件路径
- 新增工具 `study_resource_trace`（**42 个工具**）
- 资料页新增「资料溯源」卡片（输入知识点 → 命中卡片：标题 + 章节 + 命中字段 + 摘要片段 + 文件）
- 错题详情新增「查资料」按钮：按该题知识点直接反查相关资料（无知识点时提示先补）
- 新增 scripts/smoke-resource-trace.mjs（注册/去重/五类命中/科目过滤/无命中/校验），npm test 共 23 用例
- live 验证：`/resources/trace?point=原码/反码/补码` → 「找到 1 份相关资料 · 命中：关联知识点 · 第 1 章」

## 1.35.0 — 2026-12-02（P1-7 单词多模式）

- 单词页新增「多模式练习」：**拼写 / 听写 / 例句 / 选择** 四种模式
  - 拼写：看释义输入单词（大小写/空格容错）；听写：播放发音后拼写；例句：例句挖空填词；选择：英→中四选一
- 新增 `POST /words/check`（本地判分）：成绩写入 `stats.byMode`（分模式对错），答对推进一轮复习阶段、答错回第一轮，并写 StudyEvent `word.review`（result=模式/对错）
- `/words` 返回分模式汇总 `modeStats`；页面显示「拼写 x/y · 听写 · 例句 · 选择」
- 新增工具 `study_word_check`（41 个工具）
- 新增 scripts/smoke-word-modes.mjs（4 模式判分/大小写容错/阶段推进/汇总/校验/事件），npm test 共 22 用例
- 桌面实测：单词页 v1.35.0 拼写 apple → 「✓ apple · 拼写 · 第 2 轮 · 下次 2026-12-05」，分模式成绩变 拼写 1/1；验证数据已清理

## 1.34.0 — 2026-12-02（P1-6 计划自适应建议）

- 计划页新增「自适应建议」（本地规则，可解释）：按门槛未达 / 到期错题积压（≥10）/ 薄弱知识点（掌握度 <50%）/ 近 7 天事件偏少 / 计划过载（未完成 >12）生成调整建议
- 每条建议带理由与要加的任务；**接受**写入计划并记调整历史，**忽略**也留痕（rejected 标记）
- 新增 `GET /plan/adaptive`、`POST /plan/adaptive/apply`；接受/忽略分别写 StudyEvent `plan.adaptive.apply` / `plan.adaptive.dismiss`
- 页面显示现状快照（门槛未达 / 到期错题 / 未完成任务 / 近 7 天事件）
- 新增 scripts/smoke-plan-adaptive.mjs（5 类建议/接受加任务与留痕/忽略留痕/过期与缺 id 校验），npm test 共 21 用例
- 桌面实测：计划页 v1.34.0 显示两条「补薄弱点」建议（35% / 43%）+ 加入计划/忽略 + 现状行

## 1.33.0 — 2026-12-02（P1-5 测评形成性 / 总结性）

- 测评分类：**形成性**（小测 / 周测：只记录过程、错因与趋势）与 **总结性**（诊断 / 阶段 / 模考：参与达成率与门槛）
- 口径调整：达成率、题型正确率（计算题正确率等门槛）**只取总结性测评**；形成性不参与门槛，避免小测拉高/拉低达成率
- 测评记录新增 `category` 字段；`/assessments/report` 新增 `categories`（各次数）与 `attainmentBasis: summative-only`；趋势保留两类并用 category 区分
- 测评页：类型下拉显示类别（如「周测（形成性）」）、达成率说明「只取总结性」、历史测评新增 **类别** 列（形成性 / 总结性徽标）、已录次数统计
- 新增 scripts/smoke-assessment.mjs（口径只认总结性/类别计数/门槛/趋势/未知类型回退/事件带类别），npm test 共 20 用例
- 桌面实测：测评页录 1 条总结性（阶段 104/130 → 达成率 80%、门槛「四科达成率 ≥85% 未达」）+ 1 条形成性（周测 12/20，不改变达成率）；验证后已删除临时记录

## 1.32.0 — 2026-12-02（P1-4 错题诊断闭环：7 类错因 + 提示阶梯 + 变式）

- 错因分类扩到 8 类：概念 / 审题 / 计算 / 方法 / 粗心 / 记忆 / 表达 / 不确定（工具枚举、页面下拉、本地讲解同步）
- 本地诊断（`GET /mistakes/explain`）新增：
  - **提示阶梯**三级：定位（考哪个知识点）→ 方法（按错因给方法）→ 接近答案（对照你的作答与参考答案）
  - **同知识点变式题**：从题库按科目+知识点关联最多 3 道（本地规则，不调用模型）
- 查看提示写入 StudyEvent `hint.view`（result=hint-N），诊断→提示→变式→复习形成闭环留痕
- 错题详情抽屉：AI 讲解（本地）面板显示「提示 1/2/3」按钮（逐级揭示）+ 变式题列表
- 新增 scripts/smoke-explain.mjs（8 类错因解释、三级提示、变式匹配、hint 事件），npm test 共 19 用例
- 桌面实测：详情抽屉点「AI 讲解」→「提示 2」→ 展示两级提示与 2 道同知识点变式题

## 1.31.0 — 2026-12-02（P1-3 冲刺学习块执行记录）

- 冲刺页新增「冲刺学习块（计时）」：15 / 25 / 45 分钟可选，开始 → 倒计时 → 暂停并记录 / 完成 / 跳过
- 执行记录写入 `sprint_sessions.jsonl`（plannedSec/actualSec/result/targetType），并联动 StudyEvent（sprint.complete / sprint.skip，含 durationMs）
- 新增 `GET /sprint`（今日汇总：块数/总用时/按结果）+ `POST /sprint/record`
- 今日冲刺行：完成块数与分钟（不足 1 分钟显示小数）
- 新增 scripts/smoke-sprint.mjs（三种结果、时长钳制、汇总、事件联动、落盘），npm test 共 18 用例
- 桌面实测：冲刺页 v1.31.0 完成一块 17 秒冲刺 → 提示「完成一块冲刺（0.3 分钟）」+ 今日冲刺计数；验证数据已清理

## 1.30.0 — 2026-12-02（P1-2 推荐可解释 + 反馈影响排序）

- 每条学习推荐都带「推荐理由」（可解释依据）：
  知识点卡 →「掌握度 X%（低于 70% 提醒线）；已错过 N 道」；今日一题 →「来自最薄弱知识点」（最弱优先抽题）；
  单词 → 抽到的词 + 今天到期数；写作素材 → 素材库轮换说明；快讯 →「资讯频道（与备考资料分开）：来源」
- 新增推荐反馈：`POST|GET /feed/feedback`（不相关 7 天 / 已掌握 30 天 / 稍后 1 天内不再推荐），
  写入 `feed_feedback.jsonl`；dailyFeed 应用抑制并在提示行显示「已跳过 N 条」
- 推荐页每张学习卡显示理由 + 「不相关 / 已掌握 / 稍后」按钮，点击即持久化并刷新
- 新增 scripts/smoke-feed.mjs（理由字段、三种反馈抑制、校验与落盘），npm test 共 17 用例
- 桌面实测：推荐页 v1.30.0 显示「推荐理由：掌握度 43%（低于 70% 提醒线）…」与反馈按钮

## 1.29.0 — 2026-12-02（P1-1 StudyEvent 统一事件 + 指标口径）

- 新增 `events.jsonl` 统一学习事件（StudyEvent 最小模型）：eventId / action / subjectId / knowledgePointId /
  entityType / entityId / occurredAt / durationMs / result / confidence / source；`GET|POST /events`、工具 `study_events`（40 工具）
- 各模块动作接入事件：错题复习（review.complete）、背词（word.review）、打字（typing.session）、
  测评登记（assessment.add）、试卷批改（assessment.grade）、计划任务完成/重开（plan.task.complete/reopen）、资料登记（resource.add）
- 总览接口新增「指标口径」：掌握度（公式/样本/窗口/分级）、达成率、到期定义、事件统计，全部可在页面查看
- 总览页新增「指标口径（可解释）」卡片 + 近 7 天事件统计（按 action 计数）
- 新增 scripts/smoke-events.mjs（5 类动作写事件、字段完整性、直接记录与 missing-action、过滤/汇总/30 天窗口、总览口径），npm test 共 16 用例

## 1.28.1 — 2026-12-02（题库编辑 UI + 桌面 E2E 补验）

- 题库页新增「编辑」按钮与版本徽标（v1 / v2 …）：编辑表单（题干/选项/答案/知识点/难度/解析）经 `POST /questions/edit` 保存为新版本；
  内容变化后提示「内容审核已重置为未审核」；只提交有变化的字段，无变化不会生成版本
- 桌面 E2E 补验（dsh-desktop-sidecar 驱动，隔离测试数据）：
  - E19 编辑题目→v2→刷新持久化→清理：通过（截图记录）
  - E12 试卷预览：最新英语卷显示 4 篇阅读材料块 + 20 条「答案依据：第 N 段「原句」（理由）」+ 双审核状态；旧卷保持原快照（无证据行，符合不可变快照设计）
- 观察记录：桌面上第三方悬浮宠物插件会遮挡表格右下角按钮（不影响 API 与数据；验收时已挪开宠物完成操作）

## 1.28.0 — 2026-12-02（P0-4 阅读文章独立模型 + 答案证据）

- 新增 `passages.jsonl` 文章库：id / version / 正文 / wordCount / paraCount / paragraphMap（按空行分段）/ sourceMeta / status；
  `GET|POST /passages`、工具 `study_passage_add`（39 个工具）
- 题目新增 `passageId` + `evidence{paragraph, quote, reasoning}`；入库与编辑校验：文章必须存在（unknown-passage）、
  证据必填（missing-evidence）、证据原句必须出现在文章中（evidence-mismatch）
- 内容审核门禁：带独立文章的阅读题缺少证据时不得标记「已审核」
- 预览与 Word 每题显示「答案依据：第 N 段「原句」（理由）」
- 迁移：20 道英语阅读挂到 4 篇文章并补齐 20 条证据（迁移前备份 `questions.jsonl.bak-passage-migrate-*`，题目升 v2 且留 edit 历史）
- 新增 scripts/smoke-passage.mjs（文章分段/去重/三类负向/审核放行/组卷证据渲染），npm test 共 15 用例
- 实测：宿主 1.28.0；英语单科卷 46 题/150 分/0 缺口，预览与 Word 各 20 条答案依据、4 篇阅读材料

## 1.27.0 — 2026-12-02（P0-3 题目版本 + 不可变卷快照）

- 题目新增 `version` 字段：新题 v1；`POST /questions/edit` 编辑生成新版本（白名单字段：题干/选项/答案/解析/材料/知识点/难度/分值）
- 内容变化（题干/选项/答案/解析/材料/题型）自动把内容审核重置为未审核；来源/审核/核验字段禁止经编辑接口修改（400 immutable-field）
- 新增 `question_history.jsonl` 变更历史：create / edit / review / verify-source 全部留痕（含前值/新值/操作者/时间）
- 不可变卷快照：题库组卷（kind=bank）也保存 sections 快照 + questionVersions；编辑题库后历史卷题面与答案不变（蓝图卷同样记录 questionVersions）
- 新工具 `study_question_edit`（38 个工具）；`GET /dsh-study/api/questions` 返回含 version
- 新增 scripts/smoke-version.mjs（版本递增/审核重置/字段保护/无变化拒绝/快照不可变/历史留痕/蓝图卷版本记录），npm test 共 14 用例

## 1.26.1 — 2026-12-02（桌面 E2E 修复：刷新联动；E01–E16 验证通过）

- 修复：顶部「刷新」按钮此前不联动题库/试卷/资料三个页签（`QuestionsTab`/`PapersTab`/`ResourcesTab`
  未接收 `refreshKey`），改完审核/核验后需手动切页才能看到新数据；现在刷新即生效
- 题库列表项补齐 `sourceVerify` 默认值（未核验），避免未核验行显示空白
- 新增人工复核队列排序：`GET /questions?sort=risk`（待核验 > 用户上传 > 来源未知 > 公开练习 > AI 原创），
  题库页新增「按风险排序」按钮；smoke-schema 增加排序断言
- 新增 `scripts/verify-e2e-live.mjs`：只读核对运行中宿主的关键状态（版本/抓取停用/计数自洽/风险排序/试卷/测试档案）
- 新增 `audit/依赖图.md`（R2-09：host/client 模块依赖与关键调用链，本轮不做拆分重构）
- 桌面端 E2E（第二轮 E01–E16）用隔离档案 e2e-r2 全量执行通过，截图证据见
  `audit/e2e-r2-screenshots/`，API 证据见 `audit/第二轮E2E-API证据.md`；执行后已切回作者档案并清理测试数据

## 1.26.0 — 2026-12-02（第二轮整改：来源防伪 / 审核分离 / 蓝图校验 / 正式卷准入）

- 来源防伪（R2-01）：新题入库不得凭显式字段成为 official_exam——调用方声明的 official_exam 一律降级 unknown 并记录声明；
  `inferSourceType` 不再从备注文字（真题/官方/考试院）推断官方来源；官方真题只能经人工来源核验获得
- 审核字段强制（R2-02）：新题入库忽略调用方传入的 audit，一律 answer/analysis/status=unreviewed；来源核验默认 unverified
- 审核分离（R2-03）：新增 `sourceVerify{status:unverified/pending/verified/rejected, by, at, evidence, history}` 与
  `POST /questions/verify-source`（人工核验，证据不全拒绝：机构/年份/标题/URL 或文件）；核验通过才可标记 official_exam，
  驳回/待定会取消官方标记；来源核验不改变内容审核；内容审核「已审核」强制要求答案+解析都审核（否则 400 inconsistent-audit）
- 题库 UI：新增「来源核验」列与人工核验表单、内容审核「部分」标记、按内容审核/来源核验筛选、双状态计数；
  预览与 Word 每题显示「来源核验 / 内容审核」；组卷卡片新增「仅用已审核题」勾选
- 蓝图校验（R2-04）：auditBlueprint 增加算术一致性（分节 count×points=科目满分、科目满分合计=总分）、
  count 正整数/points 正数、单一题型、重复 section/题型、来源证据（publisher/fetchedAt/status/url 或 file）、
  年份与 verification 状态（verified/reference/pending；2026 蓝图标记 reference 待官方原件核验）；
  新增 scripts/smoke-blueprint.mjs（17 个负例）并入 npm test；check-blueprints 门禁同步收紧
- 正式卷准入：组卷支持 auditPolicy=warn（默认，记录未审核数量并提示）/ verified-only（只抽内容已审核题）；
  试卷记录 auditPolicy/unreviewedCount，预览头部显示已审核/未审核统计
- 文档与口径（R2-06/07/08）：README 版本徽章 1.26.0；公开资料抓取/粘贴导入按用户决策停用
  （路由返回 403 public-import-disabled，UI 显示停用说明，README 同步；代码保留，未经授权不启用）；
  交接文档与 CHANGELOG 中的本机路径替换为占位符（<PROJECT_DIR>/<DSH_HOME>/<LIBRARY_ROOT>/<BACKUP_DIR>）

## 1.25.1 — 2026-12-02（英语阅读材料 + 卷预览修复）

- 题库新增 passage（阅读材料）字段：题干 + 材料一起存储；去重哈希含材料（同题干不同文章视为不同题，无材料时与旧算法兼容）
- 试卷预览与 Word 按文章分组渲染：同一篇文章只在组首打印一次；组卷时按文章稳定排序，材料不会重复
- 英语阅读理解 20 题重建为 4 篇 × 5 题（学习习惯 / 在线学习 / 运动健康 / 城市骑行），均标 AI 原创·未审核，sourceMeta 记录替换批次
- 修复：题库组卷（kind=bank）的试卷预览此前没有题面——现在按 range.questionIds 即时组装
- 新增/更新测试：smoke-paper 增加阅读材料渲染与分组断言（预览含材料、Word 同篇只出现 1 次、题库卷预览有题面）；smoke-schema 增加同题干不同材料不入重

## 1.25.0 — 2026-12-01（P0-2b 审核入口 + P0-6 核心回归测试）

- 题库列表「审核」列从只读文本改为下拉：未审核 / 已审核 / 存疑，改动即写库
- 新接口 POST /questions/review：status=reviewed 联动确认答案+解析；disputed/unreviewed 打回未确认；
  支持单独覆盖 answer/analysis 字段；写 reviewedAt/reviewedBy/note 审核轨迹
- 试卷预览与 Word 每题 meta 行新增「审核：未审核/已审核/存疑」（与组卷快照一致，重新组卷即更新）
- 修复：新题入库不再一律「来源待核实」——按来源备注推断 sourceType 并回填 sourceMeta.title（与迁移逻辑一致）
- 核心回归测试并入 npm test：
  - scripts/smoke-review.mjs：审核默认态/联动/字段覆盖/4 个错误分支/持久化
  - scripts/smoke-paper.mjs：题数分值自洽（156 计划/10 抽到/146 缺口）、题型越界拒绝、
    严格模式 409、蓝图年份绑定、预览含审核、Word 落盘、同批组卷去重
  - scripts/smoke-schema.mjs：schema v2 来源推断/难度夹取/points/审核默认值/迁移备份不丢题
- 浏览器 E2E 验收清单：audit/浏览器E2E清单.md（9 步，配合 A08/A11 人工验收）
- P0-7 备份/恢复：exportBackup 补齐 questions.jsonl / wordbank.jsonl / typing.jsonl（此前题库不在备份里）；
  新增 POST /backup/restore（库根路径围栏 + 文件名/manifest 校验 + 白名单文件覆盖）；
  lib/docx.js 新增 readZip（本插件 zip 的只读解析）；scripts/smoke-backup.mjs 演练（导出→核对 zip→破坏→恢复→4 错误分支）并入 npm test
- 对照任务书补漏：入库近似重复检测（3-gram Jaccard ≥0.6 只报告不拦截）；不完整题目（题干为空/结构不完整）
  跳过时显式计数并提示；删除题目自动备份 questions.jsonl.bak-del-*；客户端 6 处破坏性删除统一二次确认

## 1.24.0 — 2026-12-01（P0-5 预览/Word 一致 + 严格模式开关）

- Word 与预览一致：都包含题干、选项（A./B./…）、参考答案、解析、知识点与来源类型
- 试卷页新增「缺题即取消」复选框：勾选后题量不足返回 409，不改变卷面结构

## 1.23.0 — 2026-12-01（P0-3 蓝图配置化）

- 蓝图迁移到 lib/blueprints.js：含 examYear / syllabusVersion / sourceRefs / verifiedAt，
  业务代码不再硬编码题量分值
- 档案可绑定蓝图：POST /profile/update {blueprintId}，非法 id 返回 400 unknown-blueprint
- 新接口 GET /papers/blueprints（可用蓝图列表）
- 试卷记录与预览带「考试年份 / 考纲版本」，试卷页展示来源依据链接
- 新增 scripts/check-blueprints.mjs（蓝图字段门禁）并入 npm test

## 1.22.0 — 2026-12-01（P0-4 严格组卷）

- 删除跨题型补位：选题只允许 section.kinds 内的题型，不够就报缺
- 蓝图收紧为单一题型（阅读=reading、翻译=translation、证明=proof、判断=judge、简答=short）
- 组卷自校验：题型越界/题数不符/分值不符直接拒绝落库（500 paper-invalid）
- 缺题明细：返回 gaps[{科目,题型,计划,实际,缺}]，页面与接口行都列出
- 新增 strict 模式：题量不足时 409 取消生成，不改变卷面结构

## 1.21.0 — 2026-12-01（P0-2 题库来源与审核）

- 题目 schema v2：新增 sourceType（official_exam/public_practice/ai_generated/user_uploaded/unknown）、
  sourceMeta（标题/机构/URL/获取日期/考试年份/考纲版本/许可）、audit（答案/解析/状态）、points
- AI 生成题统一标记「AI 原创练习」，不再与官方真题混淆；旧的 159 题已迁移并备份
- 题库列表新增「来源类型」「审核」两列
- 试卷预览与 Word 每题显示来源类型
- 新增 POST /questions/migrate（dry-run/apply，apply 前自动备份 questions.jsonl）

## 1.20.1 — 2026-12-01（P0-0/P0-1）

- 修复 client.js 第 990 行多余括号导致的语法错误（新客户端无法加载、宿主只能用旧 bundle）
- 新增 scripts/check-client.mjs，并入 npm test；client 语法错误会直接挡住测试
- selftest 增加安全门：必须 DSH_STUDY_LIVE_SELFTEST=1 才允许写真实宿主；端口改为 DSH_WEB_PORT
- 测试隔离核对：npm test 前后真实 profiles 均为 1（author），无新增
- 备份：_backup/dsh-study-2026-12-01-2225（源码+config+author 数据）

## 1.20.0 — 2026-12-01

- 组卷支持按单科出：全科 600 / 英语 150 / 高数 150 / 计算机专业基础 150 / C 语言 150
- 试卷列表每行新增「预览」「Word」按钮（不依赖刚生成的结果，历史卷也能直接看）
- 移除列表里点了不跳转的「在会话里打开」按钮
- 修复：组卷标题按所选科目命名，卷面满分按单科 150 计

## 1.19.0 — 2026-12-01

- 新增「公开资料导入题目」：POST /questions/import-public
  - 合规抓取：只抓用户给的公开链接，先查 robots.txt（最长前缀匹配），拒登录墙/超大页面，UA 标明用途
  - 支持粘贴 B站评论区/字幕/讲义文本；B站视频额外用公开 API 的简介兜底
  - 解析「1. 题干 / A-D 选项 / 答案：X / 解析：…」，预览确认后再入库，来源写进题目备注
  - 实测：C 语言文本 2 题 → 预览 2 / 入库 2；题库 34→36
- 题库页新增导入卡片（科目选择 + 链接 + 粘贴框 + 解析预览/确认导入）

## 1.18.1 — 2026-12-01

- 修复试卷「在线预览 / 打开 Word」点了没反应：插件界面里 window.open 被拦，
  改为页内 iframe 弹层预览 + <a download> 下载 Word，并显示文件相对路径
- 试卷预览接口实测：text/html 200（6005 字节）；docx 200（2269 字节）

## 1.18.0 — 2026-12-01

- 组卷改为「插件内直接出 Word + 在线预览」，不再建会话/丢进未分组：
  - GET /papers/blueprint：安徽专升本（合肥大学计算机）600 分蓝图
  - POST /papers/generate：按蓝图抽题库 → <库根>/出卷/*.docx，返回预览/下载地址
  - GET /papers/preview?id=：HTML 预览（题面/答案/解析/缺题位）
- 蓝图依据合肥大学 2026 章程与 2026 计算机科学与技术专业课大纲：
  计算机专业基础（选择/判断/简答）、C 语言（单选/填空/读程序/改错/补全/编程）
- 试卷页新增「按考纲组卷」卡片：生成后可在线预览或直接打开 Word

## 1.17.0 — 2026-12-01

- 修复题库组卷重复创建：同一批题再点「组卷」只提示已组过，不再无限复制卷子；
  默认标题带时:分（题库组卷 12-01 14:35），避免同名
- 设置页新增「首次向导」：考试日 + 每科 key|名称|满分|目标分 + 学习文件夹，
  一键写档案，可选同时生成周计划（每天分钟可调）
- /profile/update 支持补入档案里没有的科目

## 1.16.1 — 2026-12-01

- 修复设置页读不到当前词包配置：新增 GET /words/config，页面改为读这个接口

## 1.16.0 — 2026-12-01

- 新增「设置」页（SPEC 5.8）：
  - 学习节奏：每日词包数量、听写播放间隔（写 config.json）
  - 档案：改考试日（重算计划排期）
  - 学习文件夹只读展示（资料/词表来源）
  - 一键导出备份
- 新接口：POST /words/config、POST /profile/update

## 1.15.2 — 2026-12-01

- 生成的会话直接落到「错题集」工作区（preferredPaths 改为 [库根, 上一级]）
- 会话标题同步：session/title 事件写入 built.title（如 错题 m_…（变式））
- 实测：新建会话落在 --…-edu-~9519~9898~96C6-- 桶，workspace.json 的错题集
  sessionIds 收录该 id，投影缓存标题与 built.title 一致

## 1.15.1 — 2026-12-01

- 修复：插件新建的会话在左侧落到「未分组」
  - 原因：会话目录/投影缓存都有 cwd，但 ~/.dsh/storages/workspace.json 的
    workspaces[].sessionIds 没有登记新会话，GUI 只按 sessionIds 分组
  - 现在导入后会把新 sessionId 追加到 cwd 对应的工作区条目（最长前缀匹配），原子写回
- 清理：错题集工作区里 6 个已删除会话的残留 id

## 1.15.0 — 2026-12-01

- AI 讲解回写打通：新增 GET /session/latest（解码会话 zstd 归档取最后一条 assistant 文本）
  - 错题页「讲透它/引导我/只出变式」建会话后轮询并自动把讲解写回 analysis，页面立即能看到
  - 实测取回 1789 字（上次的 backlog 回复），异常会话返回 no-session
- 计划向导：POST /plan/generate（纯规则，可预览/应用）
  - 输入考试日、每天分钟、每科书与进度，按 基础40%/强化30%/真题20%/冲刺10% 切周
  - 实测 2027-04-17、每天 120 分钟、两科 → 20 周 46 项任务，阶段 8/6/4/2 周
  - 计划页新增「计划向导」卡片：每行「书 | 学到哪」，生成后仍可逐条改

## 1.14.1 — 2026-12-01

- 错题详情改为「独立整页视图」：覆盖主内容区、独立滚动，不再挤压其他模块
- 详情页新增「AI 讲解（本地）」：调 /mistakes/explain 就地展开判定、错因、步骤、知识卡
- 「讲透它 / 引导我 / 只出变式」仍走新建 DSH 会话（联网模型），按钮位置收敛到详情页
- 命令：详情页可返回列表（关闭）

## 1.14.0 — 2026-12-01

- 词库与今日词本分离：新增 wordbank.jsonl，大词表（如 3500 词）只进词库
  - POST /words/bank/import（支持本地文件或 http(s) 链接）
  - GET /words/bank、POST /words/bank/pick（抽 N 个进今日词本并带当天分组）
- 单词页新增「词库」卡片：导入路径/链接、词库统计、取 20 个进今日词本
- 错题详情改为右侧抽屉（fixed + 遮罩 + z-index 60）：不再挤压主内容布局，
  按钮可正常点击，点遮罩关闭
- 词表解析放宽：允许数字、点、连字符（如 3D、e-mail）

## 1.13.3 — 2026-12-01

- 单词按日期分组：新增词自动带分组标签（如 12.01），GET /words/groups、POST /words/group
- 单词页新增分组 chips（全部 / 12.01 · N）、「生成今日分组」按钮、词表新增「分组」列
- 学习文件夹改为 <LIBRARY_ROOT>/单词词包（不再指向网盘下载目录）
- 清理：删除 17 个 selftest-* 残留档案、desktop-profile 与错题集里的词包残留会话
- 说明：档案下拉里的「自检档案」会触发切换档案导致整页刷新，已随档案一起删除

## 1.13.2 — 2026-12-01

- 修复「词包导入」报 session-N already exists：宿主按 session-N 编号且不自动跳号，
  现在遇到编号冲突会重试（最多 8 次），跳过被占用的编号
- 确认会话落点：词包/错题导入落在库根所在的上级工作区（edu），不再单独占一个工作区
- 恢复 libraryRoot 到 <LIBRARY_ROOT>（被自检污染的配置已修好）

## 1.13.1 — 2026-12-01

- 修复「词包 / 错题导入」会话落点：改为落在库根所在的**工作区本身**（先试库根上级），
  不再因为 cwd 是库根子目录而单独归到一个新工作区
- 修复自检脚本失败时把全局 libraryRoot 留在 .selftest-library 的问题：
  自检子进程异常退出也会还原档案与库根
- 手动把被污染的 config.json libraryRoot 恢复到 <LIBRARY_ROOT>

## 1.13.0 — 2026-12-01

- 新增统一页头组件 PageHeader（标题 + 说明 + 右侧操作位）
- 「打字」页改为两栏练习布局：左侧练习区、右侧统计区，错误/提示跨列
- reload 脚本自动探测宿主端口（58426/50525 或 DSH_WEB_URL/DSH_WEB_PORT），不再写死 50525

## 1.12.1 — 2026-12-01

- 快讯卡片：封面左上角加来源 pill，底部显示相对时间（刚刚/N 分钟前/N 小时前）
- RSS 解析补 pubDate，资讯按来源顺序稳定展示
- 全量接口自查：健康/总览/任务/掌握度/推荐/单词/词表导入/学习文件夹/打字/题库/资料/知识卡/计划/试卷/测评/错题讲解/文件夹导入/语言包 全部 200
## 1.12.0 — 2026-12-01

- 左侧导航正式落地：StudyPage 结构改为「左栏(应用名+档案名+11 个页签竖排) + 右栏(库根/档案栏/内容)」
- 页签按钮改为整宽左对齐、圆角 10，当前项白底高亮阴影
- 左栏 sticky + 磨砂玻璃，滚动时跟随；窄屏仍自动回落顶部横条（flex 不强制）
## 1.11.1 — 2026-12-01

- 回退：fixed 定位的左侧导航会浮在整个应用上并遮挡内容，已移除；恢复顶部页签并改为 sticky
- 快讯卡片放大：最小宽度 320px、封面 160px、标题 3 行、摘要 4 行，信息量更足
## 1.11.0 — 2026-12-01

- 总览式左侧导航：桌面端页签改为固定左侧导轨（磨砂玻璃），窄屏自动回退为顶部横条
- 推荐页知识点改为「科普卡」：它是什么 / 为什么错（按错因分布）/ 怎么记，另带知识卡正文
- 热门快讯改为正方形卡片网格：封面图 + 两行标题 + 三行摘要 + 来源/原文
- 新增「冲刺」页签：D-N 倒计时、高频薄弱点 Top5（进度条）、今日一套 + 三个快捷入口
## 1.10.0 — 2026-12-01

- 新增本地错题讲解：GET /mistakes/explain?id=…（工具 study_explain_mistake，共 38 个）
- 讲解内容全部本地计算：判定、错因解释、该知识点的知识卡、同类错题、按错因给的分步动作
- 修复 mistakesFileOf 未定义（应为 mistakesFile）
## 1.9.0 — 2026-12-01

- 新增「学习文件夹」设置：资料与词表只从这里读取（/study-folder，工具 study_set_folder）
- 资料页改为学习文件夹卡片：保存路径 + 扫描导入，空路径自动回落到已保存的文件夹
- 新增词表文件导入：txt/csv/json，支持 word | 释义、word,释义（/words/import，工具 study_word_import_file）
- 英语写作句型扩充到 10 条，每条带中文翻译、用法说明、名言出处与完整例句
- 快讯改为站内卡片：抓取标题/摘要/封面图，不跳浏览器（只留小号「原文」链接）
- 修复 fs.existsSync 不可用导致的词表导入失败；过滤资讯站点的推广文案
## 1.8.0 — 2026-11-30

- 新增第 10 个页签「推荐」：每日快讯式信息流，按日期做种子——同一天稳定、隔天自动换一批
- 内容：四科薄弱知识点各 1 条 + 今日 4 词 + 今日一题（可显示答案）+ 英语写作句型 + 热门快讯
- 在线资讯接入国内可直连 RSS（少数派 / 36氪），30 分钟缓存，失败自动回落离线模式（不影响页面）
- 新增 GET /feed?fresh=1（换一批）与工具 study_daily_feed（共 34 个）
- 资料支持文件夹批量登记（D:\BaiduNetdiskDownload 实测登记 3 份）
## 1.7.0 — 2026-11-30

- 资料支持「文件夹批量登记」：网盘客户端下载完成后，直接指向那个目录，插件扫描并登记（pdf/docx/md/txt/epub/ppt/xlsx/图片）
- 只记索引路径不复制文件；按 sourcePath 去重；递归层数/数量可调
- 新工具 study_resource_import_folder（共 33 个），资料页新增输入框与按钮
## 1.6.1 — 2026-11-30

- 修复：打字页签用了 useRef 但没 import，导致整页白屏（打开什么都不显示）
- 新增 PageBoundary 兜底：任何渲染异常显示错误信息与「重试」，不再整页空白
- 总览新增「能力面板」：错题/单词/打字/题库四张独立卡片，各自带直达按钮
## 1.6.0 — 2026-11-30

- 新增第 9 个页签「打字」：拿今日词包练，实时 CPM/准确率/进度条，30/60/120 秒可选
- 借鉴 monkeytype（CPM/准确率/历史最佳）与 keybr（薄弱词统计）：打错的词进「最常打错」
- 新增 typing.jsonl 记录与 GET /typing/stats、POST /typing；工具 study_typing_stats（共 32 个）
- 打字练习与错题、单词、测评互不依赖，可单独用
## 1.5.1 — 2026-11-30

- 显示名改成「学习」：侧边栏入口与页面标题均显示「学习」（英文界面为 Study）
- 包名 / 插件 id / API 前缀仍是 dsh-study，安装与数据路径不受影响
## 1.5.0 — 2026-11-30

- 中英双语：locale/zh.json + locale/en.json（各 32 条 UI 文案），GET /dsh-study/api/locale?lang= 返回字典，未知语言回落中文
- 页面右上角新增语言切换（中文 / English），选择记在 localStorage
- 页签与总览标题接入 t()：总览/错题/测评/试卷/计划/单词/资料/题库 + 今日任务/知识点掌握度/四科进度
## 1.4.2 — 2026-11-30

- 修复：install.sh / patch-profile.mjs / check-schema.mjs / selftest.mjs 里写死了作者本机绝对路径
- 现在全部按脚本自身位置推导仓库根，别人 clone 下来直接可用
- selftest.mjs 补上缺失的 `import path`（1.4.1 里跑会 ReferenceError）
## 1.4.1 — 2026-11-30

- 修复：31 个工具的 parameters 不是合法 JSON Schema（属性里写 `required: true`），会被 provider 整串拒绝
- 现在统一归一化为 { type:'object', properties, required:[...] }，且递归处理数组 items 里的嵌套对象
- 新增 scripts/check-schema.mjs（进 npm test）：校验根节点、required 数组、数组 items、嵌套 required 残留
- 实测：新会话的 request header 里 31 个 study_* 工具 badRequired=0、badType=0
## 1.4.0 — 2026-11-30

- 借鉴 DeepTutor：知识点掌握度模型（测评得分率 − 错题惩罚 + 复习稳定性），每点带证据记录 id
- 总览新增「知识点掌握度」热力条（红=薄弱 黄=不稳 绿=稳 灰=未测）
- 今日任务的最薄弱点改用掌握度模型排序
- 错题可一键「讲透它 / 引导我 / 只出变式」三种会话模式（苏格拉底式追问：一次一问 + 三级提示）
- 新增工具 study_mastery，共 28 个
## 1.3.1 — 2026-11-30

- 修复：导入到 DSH 会话时 cwd 落到 `.dsh/profiles/desktop`（`_no-cwd`），左侧列表里看不到
- 导入会话现在按「包含学习库根的工作区」落位（你当前是 edu）
- 计划时间可调：考试日、5 个阶段起止、任务日期（顺延 1 天 / 过期标记 / 删除）
- 排期改动只存在本档案并写入调整历史，可一键恢复默认
- 各页签的「已在会话打开」成功提示都会显示
## 1.3.0 — 2026-11-30

- 视觉换成 HeroUI 风格：primary #006FEE、卡片圆角 14、Inter、soft shadow、胶囊按钮、分段式 Tabs
- 错题页新增「看板 / 列表」双视图：待确认 / 待复习 / 已完成 三列卡片
- 所有颜色与圆角收敛到 CSS 变量（--hero-*），后续换主题只改一处

## 1.2.0 — 2026-11-30

- 记录删除：错题 / 试卷 / 单词 / 资料 / 知识卡 / 测评都能删（页面上有按钮，工具 study_remove_record）
- 导入到 DSH 会话：错题、试卷、知识卡、资料、今日词包可一键开一个新会话继续做（工具 study_open_in_session）
- 导出 Word：错题本（按科目分组）、本周学习报告（统计表 + 门槛 + 建议）（工具 study_export_report）
- 新增 3 个工具，共 27 个

## 1.1.0 — 2026-11-30

- 单词播放器重做：进度条、今日词包（每天固定一包，默认 20，到期+新词优先）、换一组、速度选择、再念一遍、认识/不认识
- 复习调度升级为 FSRS 简化版：stability / difficulty / lapses，支持 grade（again/hard/good/easy）
- 今日任务（规则引擎，不调模型）：到期错题、待确认、今日词包、最薄弱知识点、未通过门槛；总览新增「今日任务」区块
- 页面内框选拆题：详情里在页面图上拖框，直接拆出逐题记录
- 新增工具：study_tasks_today、study_word_deck（共 24 个）

## 1.0.0 — 2026-11-30

- 七页签：总览 / 错题 / 测评 / 试卷 / 计划 / 单词 / 资料（含知识卡）
- 22 个会话工具（study_*），覆盖归档、裁题、批改回填、检索、复习、测评、试卷、计划、单词、资料、知识卡、档案、备份
- 批改式识别字段：verdict / gradedBy / studentAnswer / errorReason / subtype
- 裁题区：一页拆逐题，归一化裁框，页面按框渲染
- L2 题图与缩略图：浏览器画布生成，宿主落盘
- Word 听写纸：自研最小 DOCX 生成器（zlib + ZIP + OOXML）
- 多档案 + 4 个内置模板 + 页面切换/新建
- 单词朗读：Web Speech API
- 写保护：进程内单写队列（同 key 串行），配合原子写
- 备份导出：索引打包 zip + manifest
- UI：浅灰底/白卡片/居中内容列/吸顶分段标签/表格悬停与斑马纹/移动端竖排

## 0.1.0 — 2026-11-30

- 首个可用版本：页面插槽、归档去重、批改识别、错题页、总览与测评