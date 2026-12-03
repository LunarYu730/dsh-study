import fs from 'node:fs'
import path from 'node:path'
import { createStudyService } from '../lib/service.js'
import { EXAM_BLUEPRINTS, DEFAULT_BLUEPRINT_ID } from '../lib/blueprints.js'
import { readZip } from '../lib/docx.js'

const quiet = { info () {}, warn () {} }
const libraryRoot = process.argv[2]
const service = createStudyService({ logger: quiet, config: { libraryRoot } })

async function expectError (code, fn) {
  try {
    await fn()
    throw new Error('应抛错 ' + code + ' 但没有抛')
  } catch (error) {
    if (!error || error.code !== code) throw error
  }
}

const blueprint = EXAM_BLUEPRINTS[DEFAULT_BLUEPRINT_ID]
const plannedTotal = blueprint.subjects.reduce((sum, subject) => sum + subject.sections.reduce((acc, section) => acc + section.count, 0), 0)
// 蓝图题数由 lib/blueprints.js 决定：这里只校验自洽，不写死具体数字（改蓝图时测试跟着走）
const blueprintScore = blueprint.subjects.reduce((sum, subject) => sum + subject.sections.reduce((acc, section) => acc + section.count * section.points, 0), 0)
if (plannedTotal <= 0 || blueprintScore <= 0) throw new Error('蓝图计划题数/分值异常：' + plannedTotal + '/' + blueprintScore)

// 种子：控制每题题型；english 的 judge 是「跨题型干扰题」，任何 english 小节都不许抽到它
const seeds = [
  { subject: 'cs', kind: 'choice', stem: 'cs 选择 1：ASCII 码 A 的十进制值是多少？' },
  { subject: 'cs', kind: 'choice', stem: 'cs 选择 2：计算机中 1GB 等于多少 MB？' },
  { subject: 'cs', kind: 'judge', stem: 'cs 判断 1：RAM 断电后数据不丢失。' },
  { subject: 'cs', kind: 'short', stem: 'cs 简答 1：简述冯诺依曼体系结构的组成。' },
  { subject: 'c', kind: 'choice', stem: 'c 选择 1：C 语言中 int 通常占几个字节？' },
  { subject: 'c', kind: 'complete', stem: 'c 补全 1：for(______; i<10; i++) 补充初始化。' },
  { subject: 'english', kind: 'choice', stem: 'en 选择 1：Choose the best answer: ___ book.' },
  { subject: 'english', kind: 'reading', stem: 'Reading A question one: what is the best way to reduce exam anxiety?', passage: 'Passage X: Many students feel nervous before exams. The best way to reduce anxiety is to plan review early.', options: ['To sleep more', 'To plan review early', 'To avoid exams', 'To study all night'], answer: 'To plan review early', analysis: '原文直接给出 plan review early。' },
  { subject: 'english', kind: 'reading', stem: 'Reading B question one: why are bicycles popular in cities?', passage: 'Passage Y: Bicycles are cheap, healthy and cause no air pollution.', options: ['Cheap and clean', 'Fast', 'Free', 'Comfortable'], answer: 'Cheap and clean', analysis: '原文：cheap, healthy and causes no air pollution。' },
  { subject: 'english', kind: 'reading', stem: 'Reading A question two: when should students review notes?', passage: 'Passage X: Many students feel nervous before exams. The best way to reduce anxiety is to plan review early.', options: ['Within 24 hours', 'Within a week', 'Before the exam', 'After the exam'], answer: 'Within 24 hours', analysis: '原文 24 小时内复习记忆效果最好。' },
  { subject: 'english', kind: 'translation', stem: 'en 翻译 1：Translate: 熟能生巧。' },
  { subject: 'english', kind: 'judge', stem: 'en 干扰题（judge 不属于英语蓝图任何小节）。' },
  { subject: 'math', kind: 'calc', stem: 'math 计算 1：求极限 lim(x→0) sin(x)/x。' },
]
const added = await service.addQuestions({ subject: '', items: seeds.map((seed, i) => ({
  ...seed, answer: 'A', analysis: '解析 ' + i, point: '回归知识点', options: ['A', 'B', 'C', 'D'], difficulty: 3,
})) })
if (added.added !== seeds.length) throw new Error('种子入库数量不对：' + JSON.stringify(added))
const judgeSeed = seeds.find(seed => seed.subject === 'english' && seed.kind === 'judge')
const judgeStem = judgeSeed.stem

/** 某小节在当前种子池下应抽到的题数（池子小于题量时全抽）。 */
const seedCountOf = (subjectKey, section) => seeds.filter(seed => seed.subject === subjectKey && section.kinds.includes(seed.kind)).length
/** 每份卷期望被抽到的题数 = 每个小节 seedCount 求和（当前种子都少于题量）。 */
const expectedPicked = blueprint.subjects.reduce((sum, subject) => sum + subject.sections.reduce((acc, section) => acc + seedCountOf(subject.key, section), 0), 0)
/** 期望实际分值 = 每个小节抽到的题数 × 小节分值。 */
const expectedRealScore = blueprint.subjects.reduce((sum, subject) => sum + subject.sections.reduce((acc, section) => acc + seedCountOf(subject.key, section) * section.points, 0), 0)

// —— 1. 全科卷（非严格）：缺题按小节报告、题数/分值自洽、不跨题型 ——
const full = await service.generateExamPaper({})
if (full.paper.itemCount !== expectedPicked) throw new Error('全科卷应抽到 ' + expectedPicked + ' 题，实际 ' + full.paper.itemCount)
if (full.paper.itemCount + full.paper.gapCount !== plannedTotal) throw new Error('题数自校验：抽到+缺口 ≠ 计划 ' + plannedTotal)
if (full.paper.realScore !== expectedRealScore) throw new Error('分值应为 ' + expectedRealScore + '，实际 ' + full.paper.realScore)
if (full.paper.fullScore !== blueprintScore) throw new Error('全科满分应为 ' + blueprintScore + '，实际 ' + full.paper.fullScore)
if (full.paper.blueprintMeta.examYear !== '2026') throw new Error('蓝图年份绑定丢失')
// 每个小节的缺口 = 计划题数 - 抽到的题数（逐节核对，改蓝图后自动适配）
const gapOf = (key, section) => (full.paper.gaps.find(g => g.subject === key && g.section === section) || {}).missing
for (const subject of blueprint.subjects) {
  for (const section of subject.sections) {
    const expectedGap = section.count - seedCountOf(subject.key, section)
    const actualGap = gapOf(subject.key, section.name)
    if ((actualGap || 0) !== expectedGap) {
      throw new Error('缺口明细不对：' + subject.key + '/' + section.name + ' 期望 ' + expectedGap + ' 实际 ' + actualGap)
    }
  }
}
// 题型越界校验：试卷里每题必须属于它所在小节的 kinds（从落库的 paper.sections 复核）
const storedPapers = await service.listPapers({})
const fullRow = storedPapers.items.find(item => item.id === full.paper.id)
if (!fullRow) throw new Error('全科卷没有落库')
for (const subject of fullRow.sections) {
  const blueprintSubject = blueprint.subjects.find(item => item.key === subject.key)
  for (const section of subject.sections) {
    const allowed = (blueprintSubject.sections.find(item => item.name === section.name) || {}).kinds || []
    for (const question of section.questions) {
      if (!allowed.includes(question.kind)) throw new Error('题型越界：' + subject.key + '/' + section.name + ' 抽到 ' + question.kind)
    }
  }
}
const fullStems = fullRow.sections.flatMap(s => s.sections.flatMap(sec => sec.questions.map(q => q.stem)))
if (fullStems.includes(judgeStem)) throw new Error('跨题型干扰题被抽进了全科卷')
// 预览含审核状态；Word 落盘
const previewHtml = await service.paperPreview({ id: full.paper.id })
if (!previewHtml.includes('审核：未审核')) throw new Error('预览缺少审核状态')
const docxPath = path.join(libraryRoot, full.paper.file)
if (!fs.existsSync(docxPath)) throw new Error('Word 未落盘：' + docxPath)
// 阅读材料：预览与 Word 都要出现，且同一篇文章只打印一次（X 有 2 题、Y 有 1 题）
const passageX = 'Passage X: Many students feel nervous before exams. The best way to reduce anxiety is to plan review early.'
const passageY = 'Passage Y: Bicycles are cheap, healthy and cause no air pollution.'
if (!previewHtml.includes(passageX) || !previewHtml.includes(passageY)) throw new Error('预览缺少阅读材料')
const docxXml = readZip(fs.readFileSync(docxPath)).find(entry => entry.name === 'word/document.xml')
if (!docxXml) throw new Error('Word 缺少 document.xml')
const docxText = docxXml.data.toString('utf8').replace(/<[^>]+>/g, '')
const countOf = (text, probe) => text.split(probe).length - 1
const passageCountX = countOf(docxText, passageX)
const passageCountY = countOf(docxText, passageY)
if (passageCountX !== 1 || passageCountY !== 1) throw new Error('Word 阅读材料应各出现 1 次，实际 X=' + passageCountX + ' Y=' + passageCountY)

// —— 2. 严格模式：有缺口必须 409 取消 ——
await expectError('paper-incomplete', () => service.generateExamPaper({ strict: true }))

// —— 3. 单科卷（英语）：不含 judge，满分按蓝图 ——
const englishBlueprint = blueprint.subjects.find(item => item.key === 'english')
const englishPlanned = englishBlueprint.sections.reduce((sum, section) => sum + section.count, 0)
const englishPicked = englishBlueprint.sections.reduce((sum, section) => sum + seedCountOf('english', section), 0)
const englishReal = englishBlueprint.sections.reduce((sum, section) => sum + seedCountOf('english', section) * section.points, 0)
const english = await service.generateExamPaper({ subject: 'english', title: '回归英语卷' })
if (english.paper.itemCount !== englishPicked || english.paper.gapCount !== englishPlanned - englishPicked) throw new Error('英语卷题数不对：' + JSON.stringify(english.paper))
if (english.paper.realScore !== englishReal || english.paper.fullScore !== englishBlueprint.full) throw new Error('英语卷分值不对：' + JSON.stringify(english.paper))
const englishRow = (await service.listPapers({})).items.find(item => item.id === english.paper.id)
const englishStems = englishRow.sections.flatMap(s => s.sections.flatMap(sec => sec.questions.map(q => q.stem)))
if (englishStems.includes(judgeStem)) throw new Error('judge 被抽进英语卷（跨题型补位）')

// —— 3.5 正式卷准入：仅用已审核题时只抽已审核，未审核计数如实记录 ——
await service.reviewQuestion({ id: added.ids[0], status: 'reviewed' })
const verifiedOnly = await service.generateExamPaper({ auditPolicy: 'verified-only', title: '准入回归卷' })
if (verifiedOnly.paper.itemCount !== 1 || verifiedOnly.paper.gapCount !== plannedTotal - 1) throw new Error('仅用已审核题应只抽到 1 题：' + JSON.stringify(verifiedOnly.paper))
if (verifiedOnly.paper.auditPolicy !== 'verified-only' || verifiedOnly.paper.unreviewedCount !== 0) throw new Error('准入策略/未审核计数不对：' + JSON.stringify(verifiedOnly.paper))
if (full.paper.auditPolicy !== 'warn' || full.paper.unreviewedCount !== expectedPicked) throw new Error('默认策略应记录 warn 与未审核计数：' + JSON.stringify({ policy: full.paper.auditPolicy, unreviewed: full.paper.unreviewedCount }))

// —— 4. 蓝图列表可用 ——
const blueprints = await service.blueprintsList()
if (!blueprints.some(item => item.id === DEFAULT_BLUEPRINT_ID && item.examYear === '2026')) throw new Error('蓝图列表缺少默认蓝图或年份')

// —— 5. 题库组卷同一批不重复建卷（count 超池子大小 → 两批必然同题）；题库卷预览要能出题面 ——
const papersBefore = (await service.listPapers({})).items.length
const bank1 = await service.buildPaperFromBank({ title: '回归卷A', subject: 'cs', count: 99 })
const bank2 = await service.buildPaperFromBank({ title: '回归卷A', subject: 'cs', count: 99 })
if (bank2.duplicate !== true) throw new Error('第二次同批组卷应命中 duplicate')
const papersAfter = (await service.listPapers({})).items.length
if (papersAfter - papersBefore !== 1) throw new Error('同批组卷多建了卷：' + papersBefore + '→' + papersAfter)
const bankPreview = await service.paperPreview({ id: bank1.paper.id })
if (!bankPreview.includes('cs 选择 1') || !bankPreview.includes('审核：')) throw new Error('题库卷预览缺少题面或审核信息')

console.log(JSON.stringify({
  blueprint: { plannedTotal, score: blueprintScore },
  full: { itemCount: full.paper.itemCount, gapCount: full.paper.gapCount, realScore: full.paper.realScore, fullScore: full.paper.fullScore },
  english: { itemCount: english.paper.itemCount, gapCount: english.paper.gapCount, realScore: english.paper.realScore, fullScore: english.paper.fullScore },
  strict: 'paper-incomplete', verifiedOnly: verifiedOnly.paper.itemCount, gaps: full.paper.gaps.length,
}, null, 2))
