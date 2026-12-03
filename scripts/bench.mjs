/**
 * P3-5 性能基准（离线）：造 300 题 / 300 词 / 600 事件，测常用读取路径耗时。
 * 用法：npm run bench
 * 阈值按本地开发机放宽（单次 3s / 总 10s）；只做回归参考，不做绝对承诺。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createStudyService } from '../lib/service.js'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-study-bench-'))
process.env.DSH_HOME = home
const libraryRoot = path.join(home, 'library')
const service = createStudyService({ logger: { info () {}, warn () {} }, config: { libraryRoot } })

const timings = {}
async function time (name, fn) {
  const started = performance.now()
  const result = await fn()
  timings[name] = Math.round(performance.now() - started)
  return result
}

// 造数据
for (let batch = 0; batch < 3; batch += 1) {
  const items = Array.from({ length: 100 }, (_, index) => ({
    stem: '基准题 ' + (batch * 100 + index) + '：1+1=？',
    kind: 'choice',
    subject: 'cs',
    options: ['1', '2', '3', '4'],
    answer: '2',
    analysis: '1+1=2。',
    point: '基准',
  }))
  await service.addQuestions({ subject: 'cs', items })
}
await service.addWords({ words: Array.from({ length: 300 }, (_, index) => ({ word: 'bench' + index, meaning: '基准' + index })), source: 'bench' })
for (let index = 0; index < 600; index += 1) {
  await service.recordEvent({ action: index % 2 === 0 ? 'practice.answer' : 'word.review', subject: 'cs', result: 'correct', source: 'bench' })
}

const questions = await time('listQuestions', () => service.listQuestions({ limit: 100 }))
const events = await time('eventSummary', () => service.eventSummary({ days: 7 }))
const recent = await time('listEvents', () => service.listEvents({ limit: 100 }))
const metrics = await time('metricsSnapshot', () => service.metricsSnapshot({ days: 7 }))
const words = await time('listWords', () => service.listWords({ deck: 'all', limit: 300 }))
const overview = await time('overview', () => service.overview())

const total = Object.values(timings).reduce((sum, value) => sum + value, 0)
const slow = Object.entries(timings).filter(([, ms]) => ms > 3000)
const failed = []
if (questions.total !== 300) failed.push('题库应为 300：' + questions.total)
if (events.total < 600) failed.push('事件应 ≥600：' + events.total)
if (recent.items.length !== 100) failed.push('事件列表应 100 条：' + recent.items.length)
if (metrics.data.questions.total !== 300) failed.push('指标题库数不对：' + metrics.data.questions.total)
if (words.total !== 300) failed.push('单词应为 300：' + words.total)
if (slow.length > 0) failed.push('单次超过 3s：' + slow.map(([name, ms]) => name + ' ' + ms + 'ms').join(', '))
if (total > 10000) failed.push('总耗时超过 10s：' + total + 'ms')

const report = {
  ok: failed.length === 0,
  dataset: { questions: questions.total, words: words.total, events: events.total, eventList: recent.items.length, overviewLine: overview.line },
  timings,
  totalMs: total,
  failed,
}
console.log(JSON.stringify(report, null, 2))
fs.rmSync(home, { recursive: true, force: true })
process.exit(report.ok ? 0 : 1)
