# CHANGELOG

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