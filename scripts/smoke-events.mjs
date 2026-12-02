import fs from 'node:fs'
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

const eventsFile = path.join(process.env.DSH_HOME, 'dsh-study', 'profiles', 'author', 'events.jsonl')
function readEvents () {
  if (!fs.existsSync(eventsFile)) return []
  return fs.readFileSync(eventsFile, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line))
}

// 1. 各模块动作写入统一事件
await service.addAssessment({ subject: 'cs', kind: 'mini', items: [{ type: 'choice', score: 8, full: 10 }] })
const words = await service.addWords({ words: [{ word: 'event', meaning: '事件' }] })
await service.markWord({ id: words.items[0].id, known: true })
await service.recordTyping({ durationSec: 60, chars: 100, correctChars: 95, words: 20 })
const plan = await service.adjustPlan({ addTasks: [{ label: '事件任务', subject: 'cs' }], reason: '事件测试' })
await service.adjustPlan({ toggleTasks: [plan.tasks[0].id] })
await service.addResource({ title: '事件资料', file: '资料/e.pdf' })

const events = readEvents()
const actions = events.map(item => item.action)
for (const want of ['assessment.add', 'word.review', 'typing.session', 'plan.task.complete', 'resource.add']) {
  if (!actions.includes(want)) throw new Error('缺少事件 ' + want + '，实际：' + actions.join(','))
}
const sample = events[0]
for (const field of ['eventId', 'action', 'subjectId', 'knowledgePointId', 'entityType', 'entityId', 'occurredAt', 'durationMs', 'result', 'confidence', 'source']) {
  if (!(field in sample)) throw new Error('事件缺字段 ' + field)
}

// 2. 直接记录 + 校验
const direct = await service.recordEvent({ action: 'practice.start', subject: 'math', point: '极限', entityType: 'paper', entityId: 'p_x', source: 'api' })
if (!direct.ok || !direct.event.eventId.startsWith('evt_')) throw new Error('直接记录事件失败')
await expectError('missing-action', () => service.recordEvent({ subject: 'cs' }))

// 3. 列表与汇总
const list = await service.listEvents({ limit: 50 })
if (list.total < 6) throw new Error('事件总数不对：' + list.total)
const filtered = await service.listEvents({ action: 'word.review' })
if (filtered.shown !== 1 || filtered.items[0].result !== 'known') throw new Error('按动作过滤失败')
const summary = await service.eventSummary({ days: 7 })
if (summary.total < 6 || summary.byAction['assessment.add'] !== 1) throw new Error('事件汇总不对：' + JSON.stringify(summary))
if (!Object.keys(summary.byDay).includes(new Date().toISOString().slice(0, 10))) throw new Error('按天汇总缺今天')

// 4. 总览指标口径 + 事件趋势
const view = await service.overview()
if (!view.metrics || !view.metrics.mastery || !view.metrics.mastery.formula) throw new Error('总览缺少掌握度口径')
if (!view.metrics.attainment || !view.metrics.events) throw new Error('总览缺少达成率/事件口径')
if (!view.events || view.events.total < 6) throw new Error('总览事件汇总不对：' + JSON.stringify(view.events && view.events.total))

console.log(JSON.stringify({
  events: events.length,
  actions: [...new Set(actions)].sort(),
  sampleFields: Object.keys(sample).length,
  filtered: filtered.shown,
  summary: { total: summary.total, days: summary.days, byAction: summary.byAction },
  overview: { hasMetrics: true, eventTotal: view.events.total, masteryFormula: view.metrics.mastery.formula.slice(0, 40) + '…' },
}, null, 2))
