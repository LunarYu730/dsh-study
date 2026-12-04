import fs from 'node:fs'
import path from 'node:path'
import { createStudyService } from '../lib/service.js'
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

// 1. 文章独立存储：多段正文 → paragraphMap
const para1 = 'Many students study only before exams, and they often forget most of the information a week later.'
const para2 = 'A study found that those who reviewed their notes within 24 hours remembered nearly twice as much.'
const passage = await service.addPassage({
  title: '复习习惯研究',
  text: para1 + '\n\n' + para2,
  genre: '说明文',
  topic: '学习习惯',
  sourceMeta: { title: 'AI 原创练习文章', fetchedAt: '2026-12-02' },
})
if (!passage.passage || passage.passage.paraCount !== 2) throw new Error('文章分段不对：' + JSON.stringify(passage.passage))
if (!passage.passage.wordCount || passage.passage.wordCount < 20) throw new Error('词数计算不对：' + passage.passage.wordCount)
const psgId = passage.passage.id
const dup = await service.addPassage({ title: '重复文章', text: para1 + '\n\n' + para2 })
if (dup.duplicate !== true) throw new Error('重复文章未去重')
const list = await service.listPassages({})
if (list.total !== 1) throw new Error('文章列表数量不对：' + list.total)

// 2. 题目引用文章的负向校验
await expectError('unknown-passage', () => service.addQuestions({
  subject: 'english',
  items: [{ stem: '文章题 0：未知文章', passageId: 'psg_none', evidence: { paragraph: 1, quote: para1 }, answer: 'A', analysis: 'x', kind: 'reading' }],
}))
await expectError('missing-evidence', () => service.addQuestions({
  subject: 'english',
  items: [{ stem: '文章题 1：缺证据', passageId: psgId, answer: 'A', analysis: 'x', kind: 'reading' }],
}))
await expectError('evidence-mismatch', () => service.addQuestions({
  subject: 'english',
  items: [{ stem: '文章题 2：证据不匹配', passageId: psgId, evidence: { paragraph: 1, quote: '这句话不在文章里。' }, answer: 'A', analysis: 'x', kind: 'reading' }],
}))

// 3. 正向：带证据入库 + 列表可读 + 审核放行
const added = await service.addQuestions({
  subject: 'english',
  items: [{
    stem: 'According to the study, when did students remember nearly twice as much?',
    passageId: psgId,
    evidence: { paragraph: 2, quote: 'reviewed their notes within 24 hours remembered nearly twice as much', reasoning: '第二段原句直接支持答案。' },
    options: ['Within 24 hours', 'Within a week', 'The night before the exam', 'After the exam'],
    answer: 'Within 24 hours', analysis: '原文第二段。', kind: 'reading', point: '阅读理解',
  }],
})
const qid = added.ids[0]
const row = (await service.listQuestions({})).items.find(item => item.id === qid)
if (!row.passageId || !row.evidence || row.evidence.paragraph !== 2) throw new Error('题目未保存文章/证据：' + JSON.stringify(row))
await service.reviewQuestion({ id: qid, status: 'reviewed' })

// 4. 编辑校验同样生效
await expectError('unknown-passage', () => service.editQuestion({ id: qid, passageId: 'psg_none' }))
await expectError('evidence-mismatch', () => service.editQuestion({ id: qid, evidence: { paragraph: 1, quote: '不在文章里的句子' } }))

// 5. 组卷渲染：预览与 Word 都要出现「答案依据」
const gen = await service.generateExamPaper({ subject: 'english', title: '文章证据回归卷', template: 'answer' })
if (gen.paper.itemCount !== 1) throw new Error('文章卷题数不对：' + gen.paper.itemCount)
const preview = await service.paperPreview({ id: gen.paper.id })
if (!preview.includes('答案依据：第 2 段')) throw new Error('预览缺少答案依据')
if (!preview.includes('reviewed their notes within 24 hours')) throw new Error('预览缺少证据原句')
const docxPath = path.join(libraryRoot, gen.paper.file)
if (!fs.existsSync(docxPath)) throw new Error('Word 未落盘')
const xml = readZip(fs.readFileSync(docxPath)).find(entry => entry.name === 'word/document.xml').data.toString('utf8').replace(/<[^>]+>/g, '')
if (!xml.includes('答案依据：第 2 段')) throw new Error('Word 缺少答案依据')
if (!xml.includes('reviewed their notes within 24 hours')) throw new Error('Word 缺少证据原句')

console.log(JSON.stringify({
  passage: { id: psgId, wordCount: passage.passage.wordCount, paraCount: passage.passage.paraCount, paragraphMap: passage.passage.paragraphMap.length, dedup: true },
  negative: ['unknown-passage', 'missing-evidence', 'evidence-mismatch'],
  question: { passageId: row.passageId, evidenceParagraph: row.evidence.paragraph, audited: true },
  paper: { itemCount: gen.paper.itemCount, previewEvidence: true, wordEvidence: true },
}, null, 2))
