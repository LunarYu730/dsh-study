/**
 * P3-4 事件命名与指标：
 * - domain.verb 校验、别名归一（review → review.complete）
 * - 未登记但格式合法的动作进入 unknownActions，不丢事件
 * - eventSummary：按分类/Top 动作/按天；listEvents 按 category 过滤
 * - metricsSnapshot：事件 + 数据规模（题库/错题/单词/练习）
 */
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

// 1. 命名校验 + 别名
const canonical = await service.recordEvent({ action: 'review', subject: 'cs', entityType: 'mistake', entityId: 'm_test_1', result: 'mastered' })
if (!canonical.event || canonical.event.action !== 'review.complete') throw new Error('别名未归一：' + JSON.stringify(canonical.event))
if (canonical.known !== true) throw new Error('review.complete 应登记在目录')
await expectError('bad-action', () => service.recordEvent({ action: 'bad action' }))
await expectError('bad-action', () => service.recordEvent({ action: 'reviewx' }))
await expectError('missing-action', () => service.recordEvent({ action: '' }))

// 2. 未登记动作：格式合法则接收，指标里暴露
const unknown = await service.recordEvent({ action: 'custom.event', subject: 'cs', result: 'x' })
if (unknown.known !== false) throw new Error('custom.event 不应 known')
await service.recordEvent({ action: 'practice.start', entityType: 'practice', entityId: 'pr_x', result: 'fill · 2 题', source: 'practice' })
await service.recordEvent({ action: 'practice.complete', entityType: 'practice', entityId: 'pr_x', result: '2/2（100%）', source: 'practice' })
await service.recordEvent({ action: 'typing.session', result: '60cpm' })

// 3. 汇总：分类、Top、按天、未知动作
const summary = await service.eventSummary({ days: 7 })
if (summary.total < 5) throw new Error('事件总数不对：' + summary.total)
if (!summary.byCategory.review || !summary.byCategory.practice || !summary.byCategory.custom) throw new Error('分类统计不对：' + JSON.stringify(summary.byCategory))
if (!Array.isArray(summary.topActions) || summary.topActions.length === 0) throw new Error('Top 动作为空')
if (!summary.topActions.some(item => item.action === 'practice.start' && item.category === 'practice')) throw new Error('Top 动作缺 practice.start')
if (!summary.unknownActions.includes('custom.event')) throw new Error('unknownActions 缺 custom.event：' + JSON.stringify(summary.unknownActions))
if (Object.keys(summary.byDay).length !== 7) throw new Error('按天统计应为 7 天')
if (!summary.lastAt) throw new Error('lastAt 为空')

// 4. 列表按分类过滤
const practiceEvents = await service.listEvents({ category: 'practice', limit: 10 })
if (practiceEvents.items.length !== 2) throw new Error('practice 分类应有 2 条：' + practiceEvents.items.length)
const reviewEvents = await service.listEvents({ action: 'review.complete' })
if (reviewEvents.items.length !== 1) throw new Error('按 action 过滤不对')

// 5. 指标快照：数据规模
await service.addQuestions({ subject: 'cs', items: [{ stem: '指标测试：1+1=？', kind: 'choice', options: ['1', '2'], answer: '2', analysis: '1+1=2' }] })
await service.addWords({ words: [{ word: 'metric', meaning: '指标' }], source: 'test' })
const metrics = await service.metricsSnapshot({ days: 7 })
if (metrics.data.questions.total !== 1) throw new Error('题库数不对：' + metrics.data.questions.total)
if (metrics.data.words.total !== 1) throw new Error('单词数不对：' + metrics.data.words.total)
if (metrics.data.practice.total !== 0) throw new Error('练习数不对')
if (metrics.events.total !== summary.total) throw new Error('指标里的事件总数不一致')
if (!metrics.line.includes('题库 1 题')) throw new Error('指标 line 不对：' + metrics.line)

console.log(JSON.stringify({
  actions: { canonical: canonical.event.action, unknown: unknown.event.action },
  summary: { total: summary.total, byCategory: summary.byCategory, top: summary.topActions.length, unknown: summary.unknownActions, days: Object.keys(summary.byDay).length },
  list: { practice: practiceEvents.items.length, review: reviewEvents.items.length },
  metrics: metrics.data,
}, null, 2))
