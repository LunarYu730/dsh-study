/**
 * P2-1a 英语阅读/完形质量闸门：
 * - 阅读：文章存在、证据段落真实存在、引用句在第 N 段、答案/解析齐全
 * - 完形：{{1}}…{{n}} 空位完整、每空一条题、答案唯一、解析齐全
 * - 未通过：不能标「已审核」、不能进入「可正式组卷」；非英语题不受影响
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { createStudyService } from '../lib/service.js'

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

const p1 = 'Many students spend hours reading textbooks the night before an exam, yet they often forget most of the information a week later.'
const p2 = 'A study of 500 college students found that those who reviewed their notes within 24 hours of class remembered nearly twice as much as those who waited a week.'
const passage = await service.addPassage({ title: '复习时机研究', text: p1 + '\n\n' + p2 })
const psgId = passage.passage.id
if (passage.passage.paraCount !== 2) throw new Error('文章应为 2 段：' + passage.passage.paraCount)

function readingQuestion (overrides = {}) {
  return {
    stem: 'According to the study, how much did students remember when they reviewed notes within 24 hours?',
    passageId: psgId,
    evidence: { paragraph: 2, quote: 'remembered nearly twice as much', reasoning: '第二段原句。' },
    options: ['Nearly twice as much', 'Half as much', 'Nothing at all', 'Exactly the same'],
    answer: 'Nearly twice as much',
    analysis: '第二段：24 小时内复习的学生记住的内容约为一周后复习者的两倍。',
    kind: 'reading',
    point: '阅读理解',
    ...overrides,
  }
}

// 1. 合规阅读题：质量通过，审核后进入可正式组卷
const good = await service.addQuestions({ subject: 'english', items: [readingQuestion()] })
const goodId = good.ids[0]
let view = await service.listQuestions({ limit: 100 })
let row = view.items.find(item => item.id === goodId)
if (!row.quality || row.quality.checked !== true || row.quality.ok !== true) {
  throw new Error('合规阅读题应通过质量校验：' + JSON.stringify(row.quality))
}
await service.reviewQuestion({ id: goodId, status: 'reviewed' })
view = await service.listQuestions({ limit: 100 })
row = view.items.find(item => item.id === goodId)
if (row.lifecycle !== 'eligible') throw new Error('质量通过的阅读题审核后应可正式组卷：' + row.lifecycle)
if (view.qualityCounts.checked !== 1 || view.qualityCounts.ok !== 1 || view.qualityCounts.issues !== 0) {
  throw new Error('质量计数不对：' + JSON.stringify(view.qualityCounts))
}
const strictPaper = await service.generateExamPaper({ subjects: ['english'], auditPolicy: 'verified-only' })
if (strictPaper.paper.itemCount !== 1) throw new Error('正式卷应抽到质量通过的阅读题：' + strictPaper.paper.itemCount)
if (strictPaper.paper.qualityBlockedCount !== 0) throw new Error('不应有质量拦截：' + strictPaper.paper.qualityBlockedCount)

// 2. 证据段落不存在（引用句整体在文章里，能入库，但质量闸门挡住）
const badPara = await service.addQuestions({ subject: 'english', items: [readingQuestion({
  stem: '证据段落不存在：第 9 段',
  evidence: { paragraph: 9, quote: 'remembered nearly twice as much' },
})] })
let badRow = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === badPara.ids[0])
const badParaCodes = badRow.quality.issues.map(issue => issue.code)
if (!badRow.quality.issues.some(issue => issue.code === 'reading-evidence-paragraph-missing')) {
  throw new Error('应报证据段落不存在：' + JSON.stringify(badRow.quality))
}
await expectError('english-quality', () => service.reviewQuestion({ id: badPara.ids[0], status: 'reviewed' }))
if (badRow.lifecycle !== 'practice') throw new Error('质量未过不应变成可正式组卷：' + badRow.lifecycle)

// 3. 引用句不在第 N 段
const wrongPara = await service.addQuestions({ subject: 'english', items: [readingQuestion({
  stem: '引用句与段落对不上',
  evidence: { paragraph: 1, quote: 'remembered nearly twice as much' },
})] })
badRow = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === wrongPara.ids[0])
const wrongParaCodes = badRow.quality.issues.map(issue => issue.code)
if (!badRow.quality.issues.some(issue => issue.code === 'reading-evidence-quote-mismatch')) {
  throw new Error('应报引用句不在该段：' + JSON.stringify(badRow.quality))
}

// 4. 缺解析
const noAnalysis = await service.addQuestions({ subject: 'english', items: [readingQuestion({ stem: '缺解析的阅读题', analysis: '' })] })
badRow = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === noAnalysis.ids[0])
const noAnalysisCodes = badRow.quality.issues.map(issue => issue.code)
if (!badRow.quality.issues.some(issue => issue.code === 'reading-analysis-missing')) {
  throw new Error('应报缺解析：' + JSON.stringify(badRow.quality))
}
const checked = await service.checkQuestionQuality({ id: noAnalysis.ids[0] })
if (checked.pass !== false || checked.checked !== true) throw new Error('单题校验接口应返回未通过：' + JSON.stringify(checked))

// 5. 非英语题不受闸门影响（仍是 reviewed → eligible）
const cs = await service.addQuestions({ subject: 'cs', items: [{ stem: '质量闸门不适用于计算机题：1+1？', options: ['1', '2'], answer: '2', kind: 'choice', point: '测试' }] })
let csRow = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === cs.ids[0])
if (csRow.quality.checked !== false) throw new Error('计算机题不应被英语闸门检查：' + JSON.stringify(csRow.quality))
await service.reviewQuestion({ id: cs.ids[0], status: 'reviewed' })
csRow = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === cs.ids[0])
if (csRow.lifecycle !== 'eligible') throw new Error('计算机题审核后应可正式组卷：' + csRow.lifecycle)

// 6. 完形：{{1}}/{{2}} 两空，整组齐全才通过
const clozePassage = await service.addPassage({
  title: '在线学习（完形）',
  text: 'In recent years, online learning has {{1}} more and more popular. Students can study at their own {{2}} and review lessons whenever they like, which makes learning much more flexible than before.',
})
const clozeId = clozePassage.passage.id
const clozeAdded = await service.addQuestions({
  subject: 'english',
  items: [
    {
      stem: '第 1 空：online learning has ______ more and more popular.',
      passageId: clozeId,
      blank: 1,
      options: ['become', 'became', 'becomes', 'becoming'],
      answer: 'become',
      analysis: 'has + 过去分词构成现在完成时，此处用 become。',
      kind: 'cloze',
    },
    {
      stem: '第 2 空：Students can study at their own ______.',
      passageId: clozeId,
      blank: 2,
      options: ['pace', 'place', 'page', 'part'],
      answer: 'pace',
      analysis: 'at one\'s own pace 是固定搭配，意为「按自己的节奏」。',
      kind: 'cloze',
    },
  ],
})
if (clozeAdded.added !== 2) throw new Error('完形两空应入库 2 题：' + clozeAdded.added)
view = await service.listQuestions({ limit: 100 })
const clozeRows = view.items.filter(item => item.passageId === clozeId && item.kind === 'cloze')
if (clozeRows.length !== 2) throw new Error('完形题数量不对：' + clozeRows.length)
for (const item of clozeRows) {
  if (!item.quality.checked || !item.quality.ok) throw new Error('完整完形应通过质量校验：' + JSON.stringify(item.quality))
}
await service.reviewQuestion({ id: clozeRows[0].id, status: 'reviewed' })
await service.reviewQuestion({ id: clozeRows[1].id, status: 'reviewed' })
view = await service.listQuestions({ limit: 100 })
for (const item of view.items.filter(item => item.passageId === clozeId && item.kind === 'cloze')) {
  if (item.lifecycle !== 'eligible') throw new Error('完形审核后应可正式组卷：' + item.lifecycle)
}

// 7. 完形重复空位 + 缺解析
const dup = await service.addQuestions({ subject: 'english', items: [{
  stem: '第 2 空（重复登记）',
  passageId: clozeId,
  blank: 2,
  options: ['pace', 'speed'],
  answer: 'speed',
  analysis: '重复测试。',
  kind: 'cloze',
}] })
let dupRow = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === dup.ids[0])
const dupCodes = dupRow.quality.issues.map(issue => issue.code)
if (!dupRow.quality.issues.some(issue => issue.code === 'cloze-blank-duplicate')) {
  throw new Error('应报空位重复：' + JSON.stringify(dupRow.quality))
}
await expectError('english-quality', () => service.reviewQuestion({ id: dup.ids[0], status: 'reviewed' }))
await service.removeQuestion({ id: dup.ids[0] })

const cloze2 = await service.addPassage({
  title: '完形缺解析（测试）',
  text: 'Good study habits can {{1}} a big difference. Reviewing notes early helps students remember {{2}} information.',
})
const incomplete = await service.addQuestions({ subject: 'english', items: [{
  stem: '第 1 空：can ______ a big difference',
  passageId: cloze2.passage.id,
  blank: 1,
  options: ['make', 'take', 'do', 'get'],
  answer: 'make',
  analysis: '',
  kind: 'cloze',
}] })
const incompleteRow = (await service.listQuestions({ limit: 100 })).items.find(item => item.id === incomplete.ids[0])
const incompleteCodes = incompleteRow.quality.issues.map(issue => issue.code)
if (!incompleteCodes.includes('cloze-analysis-missing')) throw new Error('应报完形缺解析：' + JSON.stringify(incompleteRow.quality))
if (!incompleteCodes.includes('cloze-incomplete')) throw new Error('应报完形缺空：' + JSON.stringify(incompleteRow.quality))

// 8. 历史数据：已审核但质量未过的题（闸门上线前入库）也不能进正式卷
const health = await service.health()
const questionsFile = path.join(String(process.env.DSH_HOME || ''), 'dsh-study', 'profiles', health.profileId, 'questions.jsonl')
const legacy = {
  id: 'q_legacy_bad_quality',
  stem: '历史已审核但质量未过：证据段落不存在',
  subject: 'english',
  point: '阅读理解',
  options: ['A'],
  answer: 'A',
  analysis: '',
  evidence: { paragraph: 9, quote: 'remembered nearly twice as much', reasoning: '' },
  passageId: psgId,
  kind: 'reading',
  version: 1,
  sourceType: 'ai_generated',
  sourceVerify: { status: 'unverified' },
  audit: { answer: 'reviewed', analysis: 'reviewed', status: 'reviewed' },
  source: { paperId: null, note: 'legacy' },
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
}
const raw = await fs.readFile(questionsFile, 'utf8')
await fs.writeFile(questionsFile, raw.trimEnd() + '\n' + JSON.stringify(legacy) + '\n')
let legacyRow = (await service.listQuestions({ limit: 1000 })).items.find(item => item.id === legacy.id)
if (!legacyRow || legacyRow.lifecycle !== 'practice') throw new Error('质量未过的已审核历史题不应可正式组卷：' + JSON.stringify(legacyRow && legacyRow.lifecycle))
if (!legacyRow.quality || legacyRow.quality.ok !== false) throw new Error('历史题应被质量闸门判未过：' + JSON.stringify(legacyRow.quality))
const legacyPaper = await service.generateExamPaper({ subjects: ['english'], auditPolicy: 'verified-only' })
const legacyIds = new Set((legacyPaper.paper.questionVersions || []).map(item => item.id))
if (legacyIds.has(legacy.id)) throw new Error('历史质量未过题进了正式卷')
if (!(legacyPaper.paper.qualityBlockedCount >= 1)) throw new Error('应统计被质量闸门挡住的已审核题：' + legacyPaper.paper.qualityBlockedCount)
await service.removeQuestion({ id: legacy.id })

// 9. 被挡住的题不能进正式卷
const blocked = await service.generateExamPaper({ subjects: ['english'], auditPolicy: 'verified-only' })
const eligibleIds = new Set((blocked.paper.questionVersions || []).map(item => item.id))
if (eligibleIds.has(noAnalysis.ids[0]) || eligibleIds.has(badPara.ids[0])) {
  throw new Error('质量未过的题进了正式卷：' + JSON.stringify([...eligibleIds]))
}

console.log(JSON.stringify({
  reading: { goodLifecycle: 'eligible', qualityCounts: view.qualityCounts },
  issues: { badParagraph: badParaCodes, wrongParagraph: wrongParaCodes, noAnalysis: noAnalysisCodes },
  cloze: { rows: clozeRows.length, completeSetEligible: true, duplicate: dupCodes, incomplete: incompleteCodes },
  paper: { itemCount: blocked.paper.itemCount, qualityBlockedCount: legacyPaper.paper.qualityBlockedCount },
}, null, 2))
