import { createStudyService } from '../lib/service.js'

const quiet = { info() {}, warn() {} }
const service = createStudyService({ logger: quiet, config: { libraryRoot: process.argv[2] } })

const a1 = await service.addAssessment({
  subject: 'cs', kind: 'weekly',
  items: [{ type: 'choice', score: 28, full: 40 }, { type: 'fill', score: 18, full: 30 }, { type: 'calc', score: 20, full: 30 }],
})
const paper = await service.savePaper({ subject: 'cs', kind: 'weekly', title: '计基周测', sections: [{ name: '一、选择', items: [{ no: 1 }, { no: 2 }] }], fullScore: 100 })
const graded = await service.gradePaper({ id: paper.item.id, totalScore: 72, items: [{ type: 'overall', score: 72, full: 100 }] })
const report = await service.assessmentReport({})

const plan1 = await service.adjustPlan({ addTasks: [{ label: '计基 15 题', subject: 'cs' }], reason: '启动' })
const plan2 = await service.adjustPlan({ toggleTasks: [plan1.tasks[0].id] })

const words = await service.addWords({ words: [{ word: 'abandon', meaning: '放弃' }, { word: 'abandon', meaning: '重复' }, { word: 'bias', meaning: '偏见' }] })
const marked = await service.markWord({ id: words.items[0].id, known: true })

const resource = await service.addResource({ title: '计算机基础教程', file: '资料/a.pdf', summary: '摘要' })
const card = await service.addCard({ subject: 'cs', point: '原码/反码/补码', title: '符号位', body: '正数符号位为 0', fromMistake: ['m_20261130_005'] })

const papers = await service.listPapers({})
const wordList = await service.listWords({})
const resList = await service.listResources({})
const cardList = await service.listCards({ q: '符号位' })
const ov = await service.overview()

console.log(JSON.stringify({
  assessment1: { id: a1.item.id, total: a1.item.totalScore, full: a1.item.fullScore, rate: a1.attainment ? a1.attainment.rate : null },
  paper: { id: paper.item.id, itemCount: paper.item.itemCount, status: paper.item.status },
  graded: { assessmentId: graded.assessment.id, total: graded.assessment.totalScore, backfill: papers.items[0].status },
  report: { attainmentRate: report.attainment.cs ? report.attainment.cs.rate : null, gates: report.gates.map(g => g.label + '=' + g.status + '(' + g.current + ')') },
  plan: { tasks: plan2.tasks.length, done: plan2.tasks[0] ? plan2.tasks[0].done : null, adjustments: plan2.adjustments.length },
  words: { added: words.added, skipped: words.skipped, markedStage: marked.item.stage, due: wordList.due, total: wordList.total },
  resource: { id: resource.item.id, total: resList.total },
  card: { id: card.item.id, hits: cardList.items.length },
  overview: { counts: ov.counts, attainment: Object.fromEntries(Object.entries(ov.attainment).map(([k, v]) => [k, v ? v.rate : null])), gates: ov.gates.map(g => g.label + ':' + g.status) },
}, null, 2))
