import { createStudyService } from '../lib/service.js'

const quiet = { info () {}, warn () {} }
const libraryRoot = process.argv[2]
const service = createStudyService({ logger: quiet, config: { libraryRoot } })

// 1. 总结性（阶段）与形成性（周测）：达成率只认总结性
await service.addAssessment({
  subject: 'cs', kind: 'phase', date: '2026-12-01',
  items: [{ type: 'calc', score: 104, full: 130 }],
  knowledge: [{ point: '数制转换', score: 104, full: 130 }],
})
const formative = await service.addAssessment({
  subject: 'cs', kind: 'weekly', date: '2026-12-02',
  items: [{ type: 'calc', score: 30, full: 150 }],
})
if (formative.category !== 'formative') throw new Error('周测应为形成性：' + formative.category)

const report = await service.assessmentReport({ subject: 'cs' })
const cs = report.attainment.cs
if (!cs || cs.rate !== 0.8) throw new Error('达成率应只取总结性（0.8），实际：' + JSON.stringify(cs))
if (report.categories.summative !== 1 || report.categories.formative !== 1) throw new Error('类别计数不对：' + JSON.stringify(report.categories))
if (report.attainmentBasis !== 'summative-only') throw new Error('缺 attainmentBasis')
if (report.calcRate !== 0.8) throw new Error('计算题正确率应取总结性（104/130=0.8），实际：' + report.calcRate)

// 2. 趋势保留两种类别
const trend = report.trend
if (trend.length !== 2) throw new Error('趋势条数不对：' + trend.length)
if (!trend.some(item => item.category === 'summative') || !trend.some(item => item.category === 'formative')) throw new Error('趋势缺类别：' + JSON.stringify(trend))

// 3. 门槛：subject.attainment 用总结性的 0.8
const gates = report.gates.filter(gate => gate.metric === 'subject.attainment')
if (gates.length === 0) throw new Error('没有 subject.attainment 门槛可验')
if (gates[0].current !== 0.8) throw new Error('门槛当前值应 0.8，实际：' + gates[0].current)

// 4. 总览：达成率同口径 + 指标口径说明
const view = await service.overview()
const viewCs = view.attainment.cs
if (!viewCs || viewCs.rate !== 0.8) throw new Error('总览达成率应 0.8，实际：' + JSON.stringify(viewCs))
if (!view.metrics.attainment.definition.includes('总结性')) throw new Error('总览口径未说明总结性：' + view.metrics.attainment.definition)

// 5. 未知 kind 默认 mini（形成性）；模考仍只算 mock
const unknown = await service.addAssessment({ subject: 'cs', kind: 'unknown-kind', items: [{ type: 'choice', score: 5, full: 10 }] })
if (unknown.item.kind !== 'mini' || unknown.category !== 'formative') throw new Error('未知类型应回退小测（形成性）：' + JSON.stringify({ kind: unknown.item.kind, category: unknown.category }))
const mock = await service.addAssessment({ subject: 'cs', kind: 'mock', items: [{ type: 'calc', score: 100, full: 150 }], totalScore: 100, fullScore: 150 })
if (mock.category !== 'summative') throw new Error('模考应为总结性')

// 6. 记录带类别 + 事件
const rows = (await service.listAssessments({ limit: 10 })).items
const phaseRow = rows.find(row => row.kind === 'phase')
if (!phaseRow || phaseRow.category !== 'summative') throw new Error('测评记录缺 category')
const events = (await service.listEvents({ action: 'assessment.add', limit: 10 })).items
if (!events.some(item => String(item.result).includes('总结性'))) throw new Error('测评事件未带类别：' + JSON.stringify(events.map(item => item.result)))

console.log(JSON.stringify({
  attainment: { cs: cs.rate, basis: report.attainmentBasis },
  categories: report.categories,
  calcRate: report.calcRate,
  gate: { metric: gates[0].metric, current: gates[0].current },
  trend: trend.map(item => ({ kind: item.kind, category: item.category })),
  unknownKind: { kind: unknown.item.kind, category: unknown.category },
  mock: { kind: 'mock', category: mock.category },
}, null, 2))
