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

// 1. 完成 / 暂停 / 跳过 三种记录
const done = await service.recordSprint({ targetType: 'mistakes', plannedSec: 900, actualSec: 120, result: 'done' })
if (!done.ok || done.session.plannedSec !== 900 || done.session.actualSec !== 120) throw new Error('完成记录不对：' + JSON.stringify(done))
const paused = await service.recordSprint({ targetType: 'paper', plannedSec: 60, actualSec: 30, result: 'paused' })
const skipped = await service.recordSprint({ plannedSec: 900, actualSec: 40, result: 'skipped' })
if (paused.session.result !== 'paused' || skipped.session.result !== 'skipped') throw new Error('暂停/跳过记录不对')

// 2. 参数校验与钳制
await expectError('bad-result', () => service.recordSprint({ plannedSec: 900, actualSec: 10, result: 'unknown' }))
const clamped = await service.recordSprint({ plannedSec: 10, actualSec: -5, result: 'done' })
if (clamped.session.plannedSec !== 60 || clamped.session.actualSec !== 0) throw new Error('时长钳制不对：' + JSON.stringify(clamped.session))

// 3. 今日汇总
const summary = await service.sprintSummary({})
if (summary.count !== 4) throw new Error('汇总块数不对：' + summary.count)
if (summary.totalSec !== 190) throw new Error('汇总秒数不对：' + summary.totalSec)
if (summary.byResult.done !== 2 || summary.byResult.paused !== 1 || summary.byResult.skipped !== 1) throw new Error('按结果统计不对：' + JSON.stringify(summary.byResult))
if (!summary.line.includes('完成')) throw new Error('汇总提示不对：' + summary.line)

// 4. 事件联动：完成/暂停记 sprint.complete，跳过记 sprint.skip
const events = (await service.listEvents({ limit: 100 })).items
const completes = events.filter(item => item.action === 'sprint.complete')
const skips = events.filter(item => item.action === 'sprint.skip')
if (completes.length !== 3 || skips.length !== 1) throw new Error('冲刺事件数量不对：complete=' + completes.length + ' skip=' + skips.length)
const doneEvent = completes.find(item => item.entityId === done.session.id)
if (!doneEvent || doneEvent.durationMs !== 120000) throw new Error('事件耗时不对：' + JSON.stringify(doneEvent))

// 5. 落盘
const file = path.join(process.env.DSH_HOME, 'dsh-study', 'profiles', 'author', 'sprint_sessions.jsonl')
if (!fs.existsSync(file)) throw new Error('冲刺记录未落盘')
const rows = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line))
if (rows.length !== 4) throw new Error('落盘行数不对：' + rows.length)

console.log(JSON.stringify({
  sessions: { done: done.session.id, paused: paused.session.id, skipped: skipped.session.id },
  clamped: { plannedSec: clamped.session.plannedSec, actualSec: clamped.session.actualSec },
  summary: { count: summary.count, totalSec: summary.totalSec, byResult: summary.byResult },
  events: { sprintComplete: completes.length, sprintSkip: skips.length, firstDurationMs: completes.find(item => item.entityId === done.session.id).durationMs },
  fileRows: rows.length,
}, null, 2))
