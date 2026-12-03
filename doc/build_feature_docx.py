# -*- coding: utf-8 -*-
"""生成 dsh-study 功能介绍 Word 文档（含截图）。"""
import os
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'doc', 'screenshots')
OUT = os.path.join(ROOT, 'doc', 'dsh-study-功能介绍-v1.63.0.docx')
VERSION = 'v1.63.0'

doc = Document()

# 页面与字体
for section in doc.sections:
    section.top_margin = Cm(2)
    section.bottom_margin = Cm(2)
    section.left_margin = Cm(2.2)
    section.right_margin = Cm(2.2)

style = doc.styles['Normal']
style.font.name = 'Microsoft YaHei'
style.font.size = Pt(10.5)
style.element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')

for name, size in [('Title', 26), ('Heading 1', 16), ('Heading 2', 13), ('Heading 3', 11.5)]:
    st = doc.styles[name]
    st.font.name = 'Microsoft YaHei'
    st.element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
    st.font.size = Pt(size)
    st.font.color.rgb = RGBColor(0x11, 0x18, 0x1C)


def p(text='', bold=False, size=None, color=None, align=None, space_after=4):
    para = doc.add_paragraph()
    run = para.add_run(text)
    run.bold = bold
    if size:
        run.font.size = Pt(size)
    if color:
        run.font.color.rgb = RGBColor(*color)
    if align == 'center':
        para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    para.paragraph_format.space_after = Pt(space_after)
    return para


def bullet(text):
    para = doc.add_paragraph(style='List Bullet')
    run = para.add_run(text)
    run.font.name = 'Microsoft YaHei'
    run.element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
    para.paragraph_format.space_after = Pt(2)
    return para


def image(name, caption=None):
    path = os.path.join(SHOTS, name)
    if not os.path.exists(path):
        p('[缺图：%s]' % name)
        return
    para = doc.add_paragraph()
    para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = para.add_run()
    run.add_picture(path, width=Cm(15.6))
    if caption:
        cap = doc.add_paragraph()
        cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
        r = cap.add_run(caption)
        r.font.size = Pt(9)
        r.font.color.rgb = RGBColor(0x71, 0x71, 0x7A)


def table(headers, rows, widths=None):
    t = doc.add_table(rows=1, cols=len(headers))
    t.style = 'Light Grid Accent 1'
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, h in enumerate(headers):
        cell = t.rows[0].cells[i]
        cell.text = ''
        run = cell.paragraphs[0].add_run(h)
        run.bold = True
        run.font.size = Pt(9.5)
    for row in rows:
        cells = t.add_row().cells
        for i, value in enumerate(row):
            cells[i].text = ''
            run = cells[i].paragraphs[0].add_run(str(value))
            run.font.size = Pt(9)
            run.font.name = 'Microsoft YaHei'
            run.element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
    doc.add_paragraph()


# ── 封面 ──────────────────────────────────────────────
p('dsh-study', bold=True, size=30, align='center', space_after=2)
p('插件功能介绍', bold=True, size=22, align='center', space_after=2)
p('版本 %s  ·  2026-12-03' % VERSION, size=11, align='center', color=(0x71, 0x71, 0x7A), space_after=20)
p('专升本 / 考研 / 四六级都能用的本地备考学习助手', size=12, align='center', space_after=4)
p('拍照归档 → 会话识别 → 逐题入库 → 复习调度 → 测评与门槛 → 组卷与导出', size=10.5, align='center', color=(0x52, 0x52, 0x5B), space_after=30)
p('数据全部在本机；联网只在你主动触发时发生（快讯 RSS、词表链接、原文链接）。', size=9.5, align='center', color=(0x71, 0x71, 0x7A))
doc.add_page_break()

# ── 一、它解决什么 ─────────────────────────────────────
doc.add_heading('一、它解决什么', level=1)
p('错题本的通病是「记了不看」。dsh-study 把四件事串成一条闭环：')
p('入库：错题拍照 → 去重归档 → 会话内按题拆分 → 逐题记录；题库带来源分类与两套独立审核。', bold=True)
p('复习：简化版 FSRS 调度（stability / difficulty / lapses），到期自动进今日任务。', bold=True)
p('诊断：测评 → 达成率 / 门槛；知识点掌握度可回溯到具体错题。', bold=True)
p('产出：按考纲蓝图组卷（缺题明示、不跨题型凑题）、错题本 / 周报 / 听写纸 Word、一键导入会话继续讲。', bold=True)
p('')
p('核心设计原则：', bold=True)
table(['原则', '做法'], [
    ['本地优先', '识别、判分、统计都在本机；不调用模型（除非你在会话里主动用 AI 老师）'],
    ['可解释', '每个数字都有口径说明（总览页「指标口径」）'],
    ['可追溯', '题目有版本/审核/来源；复习有历史；事件有统一命名'],
    ['不丢数据', '卸载不删数据；备份 zip + manifest；破坏性操作前自动 .bak'],
])

# ── 二、13 个页签 ─────────────────────────────────────
doc.add_heading('二、13 个页签', level=1)
p('左侧栏「学习」进入插件页。右上角可切「中文 / English」，档案下拉可切换多档案。')

tabs = [
    ('1. 总览', ['D-N 倒计时、阶段、能力面板（错题到期 / 今日词 / 打字 / 题库）、指标口径解释、最近动态。',
                 '适合每天打开先看「今天该干什么」。'], '01-总览.png', '总览'),
    ('2. 推荐', ['每日推荐流：薄弱知识点（带掌握度与错题证据）、今日单词、今日一题、写作句型、热门快讯。',
                 '每条学习推荐都有「推荐理由」，可标「不相关 / 已掌握 / 稍后」影响后续排序。'], '02-推荐.png', '推荐'),
    ('3. 冲刺', ['D-N 倒计时 + 高频薄弱点 Top5 + 计时学习块（15/25/45 分钟，完成/暂停/跳过留痕）+ 今日一套 + 快捷入口。',
                 '适合考前/碎片时间的「限时冲刺」。'], '03-冲刺.png', '冲刺'),
    ('4. 错题', ['看板（待确认 / 待复习 / 已完成）+ 列表现，支持搜索、筛选、按风险排序。',
                 '详情可编辑（含来源说明）、框选拆题、旋转、复习推进、8 类错因、三级提示阶梯、同知识点变式题、资料溯源。',
                 '「讲透它 / 引导我 / 只出变式」三个按钮全部在本地展开（不跳 DSH 会话）。'], '04-错题.png', '错题'),
    ('5. 测评', ['录入各题型得分；区分形成性（小测/周测，只记过程）与总结性（诊断/阶段/模考，参与达成率与门槛），看趋势与门槛判定。'],
     '05-测评.png', '测评'),
    ('6. 试卷', ['按考纲蓝图组卷（严格模式可选）、登记已出好的卷子、录分后自动生成测评；在线预览、导出 Word / JSON / CSV。',
                 '页面顶部会显示蓝图依据（院校/年份/考纲版本/来源链接）。'], '06-试卷.png', '试卷'),
    ('7. 计划', ['考试日、5 个阶段起止、任务日期都能自己调，改动进「调整历史」；',
                 '自适应建议（门槛/积压/薄弱点/过载）可预览后加入或忽略。'], '07-计划.png', '计划'),
    ('8. 单词', ['今日词本（只放自己录入/回收的词）、词库（txt/csv/json/zip/百词斩 zpk 导入，可单独练习不写入今日词本）、进度条、朗读、听写纸导出。',
                 '多模式练习（拼写/听写/例句/选择），成绩进分模式统计与复习阶段。'], '08-单词.png', '单词'),
    ('9. 资料', ['学习文件夹扫描导入、PDF 讲义索引 + 知识卡；',
                 '资料可关联知识点/章节/页码/段落/原句，按知识点反查命中字段与摘要片段。'], '09-资料.png', '资料'),
    ('10. 题库', ['整卷识别沉淀的题目；来源分类、来源核验、内容审核、生命周期（可练习 / 待审核 / 可正式组卷 / 停用）。',
                  '质量闸门：英语阅读/完形（文章/证据段落/答案/解析/空位完整）、写作/翻译 rubric、数学独立数值校验、计算机版本绑定、C 语言编译环境与测试用例（只静态检查）。',
                  '支持编辑生成新版本（历史卷不变）、按知识点或蓝图抽题组卷、JSON/CSV 导出与导入（先预演）。'], '10-题库.png', '题库'),
    ('11. 练习', ['互动练习：填空题 / 阅读理解 / 题组（试卷），本地判分不调模型；作答前不显示答案，完成后写 practice.answer / practice.complete 事件。',
                  '未完成练习可续学；阅读理解文章可点词查义（LWT 风格），标记生词/在学/已会并回收进今日词本。'], '11-练习.png', '练习'),
    ('12. 打字', ['拿今日词包练打字：两栏练习 + 统计（CPM / 准确率 / 薄弱词），本地记录。'], '12-打字.png', '打字'),
    ('13. 设置', ['首次向导（考试日 / 科目 / 学习文件夹）、学习节奏、档案、学习文件夹、运行指标、数据备份、隐私与联网开关。'], '13-设置.png', '设置'),
]
for title, descs, shot, caption in tabs:
    doc.add_heading(title, level=2)
    for d in descs:
        bullet(d)
    image(shot, caption)

doc.add_page_break()
doc.add_heading('三、附加能力', level=1)

doc.add_heading('1. 错题本地引导（不跳会话）', level=3)
p('「引导我」在本地展开提示阶梯（提示 1/2/3），先定位再给方法，不直接抛答案。')
image('14-错题详情-引导.png', '错题详情 · 引导模式')

doc.add_heading('2. 本地变式（同知识点题库题）', level=3)
p('「只出变式」列出同科目同知识点的题库变式题，本地规则、不调模型。')
image('15-错题详情-变式.png', '错题详情 · 变式模式')

doc.add_heading('3. 快讯本地弹层', level=3)
p('推荐页的热门快讯点卡片即可在本地看摘要，不跳浏览器；保留「打开原文」与「留在本地」。')
image('16-快讯本地弹层.png', '快讯本地弹层')

doc.add_heading('4. 试卷预览', level=3)
p('题干、材料、选项、答案、解析、来源、审核状态一次看全。')
image('17-试卷预览.png', '试卷预览')

doc.add_heading('5. 题库导入预演', level=3)
p('导入前先预演：可导入 / 重复 / 错误行 / 官方真题降级一目了然。')
image('18-题库导入预演.png', '题库导入预演')

doc.add_heading('6. 运行指标', level=3)
p('近 N 天事件分类、数据规模、未登记事件名。')
image('19-运行指标.png', '设置页 · 运行指标')

doc.add_heading('7. 隐私与联网', level=3)
p('关闭联网后只读本地数据；也可用环境变量 DSH_STUDY_OFFLINE=1 全局禁用。')
image('20-隐私与联网.png', '设置页 · 隐私与联网')

doc.add_page_break()

# ── 四、工具 ─────────────────────────────────────────
doc.add_heading('四、54 个会话工具', level=1)
p('在 DSH 会话里直接说人话，模型会调对应工具。')
table(['分组', '工具'], [
    ['入口', 'study_status / study_overview / study_tasks_today / study_daily_feed / study_events / study_metrics'],
    ['错题', 'study_import_images / study_split_page / study_mistake_update / study_mistakes_list / study_mistake_search / study_grading_summary / study_review / study_explain_mistake'],
    ['测评/试卷', 'study_assessment_add / study_report / study_paper_save / study_paper_from_bank'],
    ['题库', 'study_question_add / study_question_edit / study_questions_list / study_question_quality / study_passage_add'],
    ['练习', 'study_practice_start / study_practice_answer / study_practice_status'],
    ['查词/回收', 'study_word_lookup / study_word_mark / study_word_recycle'],
    ['导入导出', 'study_questions_export / study_questions_import / study_papers_export'],
    ['计划/单词/资料/状态', 'study_plan_adjust / study_word_add / study_word_deck / study_word_import_file / study_resource_save / study_resource_import_folder / study_card_save / study_state_update / study_set_folder'],
    ['诊断与协作', 'study_mastery / study_open_in_session / study_remove_record / study_typing_stats'],
    ['导出', 'study_export_report / study_export_dictation / study_export_backup'],
    ['多档案', 'study_profile_list / study_profile_create / study_profile_switch'],
])
p('典型用法：', bold=True)
bullet('「把这张错题图归档并拆成题」→ study_import_images + study_split_page')
bullet('「今天学什么」→ study_tasks_today / study_overview')
bullet('「这道题为什么错」→ study_explain_mistake（本地结构化讲解，不调模型）')
bullet('「把这套卷子录入题库」→ study_questions_list + study_question_add')
bullet('「导出错题本」→ study_export_report')

# ── 五、数据与隐私 ───────────────────────────────────
doc.add_heading('五、数据、隐私与备份', level=1)
table(['内容', '位置'], [
    ['题库图片', '库根（默认 ~/Desktop/错题集/<科目>/<年-月>/）'],
    ['索引（JSONL）', '~/.dsh/dsh-study/profiles/<档案>/'],
    ['全局设置', '~/.dsh/dsh-study/config.json'],
    ['组卷 Word', '库根 出卷/'],
    ['备份 / 导出', '库根 备份/、导出/'],
])
bullet('卸载不删数据：索引和题图都不在插件目录里。')
bullet('备份：页面「导出备份」或 study_export_backup（zip + manifest）；恢复走 /backup/restore（校验 manifest 与白名单）。')
bullet('隐私：核心学习数据零外发；联网仅在快讯 RSS、词表链接、原文链接等主动场景；公开页抓取默认停用。')
bullet('离线模式：设置页开关或 DSH_STUDY_OFFLINE=1，开启后快讯/摘要/链接导入直接拒绝。')

# ── 六、工程与性能 ───────────────────────────────────
doc.add_heading('六、工程与性能', level=1)
bullet('客户端：client-src/boot.js + client-src/parts/（20 个片段）→ npm run build:client 生成 client.js；npm test 校验一致性。')
bullet('服务端：lib/service.js + 8 个领域模块（schedule / service-files / question-quality / practice / words / events / log / transfer）。')
bullet('性能：页签只渲染当前页；移除 backdrop-filter；npm run bench 基准（300 题 / 300 词 / 600 事件）。')
bullet('测试：npm test 39 项；npm run privacy:check 隐私静态审查；node scripts/check-client-build.mjs 构建一致性。')
p('')
p('npm test                # 全量回归', size=9.5)
p('npm run build:client    # 改页面后重新构建', size=9.5)
p('npm run bench           # 性能基准', size=9.5)
p('npm run privacy:check   # 隐私/日志静态检查', size=9.5)

# ── 七、可优化点 ─────────────────────────────────────
doc.add_heading('七、现状与可优化点（供评估）', level=1)
p('以下是这次实现里观察到的可优化方向，按「收益 / 成本」大致排序：')
points = [
    '错题识别仍依赖会话模型：图片入库后是 pending，需要会话内的模型识别；本地只做归档与字段校对。可考虑接入本地 OCR/版面分析，减少会话依赖。',
    '变式题是「同知识点题库题」：本地不生成新题；题库不足时变式列表会空。可考虑模板化生成（数学参数化、英语同义改写）。',
    '快讯摘要依赖 RSS 自带 description：部分源只有标题，弹层内容会偏短；可考虑正文抽取（已有 fetchArticleSummary，但覆盖有限）。',
    '页签切换会重新挂载并拉数据：这是性能优化后的取舍（只渲染当前页），快速来回切换会有一次接口往返；可加轻量缓存/保持最近 1-2 页。',
    '列表页数据量上限：错题/题库列表默认 100 条，超大题库需要分页或虚拟滚动。',
    '英语词典是本地词库匹配：上下文查词只查生词本/词库/今日词本，没有离线词典；无释义时会提示手动补。',
    '移动端/窄屏：布局主要按 1366 宽设计，窄屏下侧栏与表格可进一步适配。',
    '多档案并行：档案切换是全局的，暂不支持同屏对比两个档案。',
    '性能仍是经验优化：没有接入 FPS/长任务监控；可加前端性能埋点（首次渲染、切页耗时、长任务）。',
    '测试偏向服务端：客户端目前只有语法/构建校验，缺少组件级测试；可引入轻量渲染测试。',
]
for i, text in enumerate(points, 1):
    para = doc.add_paragraph(style='List Number')
    run = para.add_run(text)
    run.font.size = Pt(10)
    run.font.name = 'Microsoft YaHei'
    run.element.rPr.rFonts.set(qn('w:eastAsia'), '微软雅黑')
    para.paragraph_format.space_after = Pt(2)

# ── 八、文件结构 ─────────────────────────────────────
doc.add_heading('八、文件结构', level=1)
for line in [
    'index.js                 宿主入口（路由 + 54 工具）',
    'lib/                     服务端（service + 8 领域模块 + http/tools/docx/blueprints/session）',
    'client-src/              页面源（boot + 20 parts）',
    'client.js                构建产物（13 页签）',
    'locale/                  中英文字典',
    'audit/                   验收清单、截图、验收报告',
    'SPEC.md                  需求与验收口径',
    'CHANGELOG.md             版本变更',
    'PRIVACY.md               数据与隐私说明',
]:
    para = doc.add_paragraph()
    run = para.add_run(line)
    run.font.name = 'Consolas'
    run.font.size = Pt(9)
    para.paragraph_format.space_after = Pt(0)

doc.add_paragraph()
p('本文档截图来自 v1.63.0 桌面实测（1366×768）。', size=9, color=(0x71, 0x71, 0x7A))

doc.save(OUT)
print('WROTE', OUT, os.path.getsize(OUT))
