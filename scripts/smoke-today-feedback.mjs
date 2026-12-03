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

const today = await service.todaySnapshot()
if (!today.ok || today.tasks.length === 0) throw new Error('初始今天没有任务，无法测试反馈')
const task = today.tasks[0]

// 1. 稍后：追加一条今日计划任务，任务仍在
const later = await service.recordTodayFeedback({ id: task.id, mode: 'later' })
if (!later.ok || later.mode !== 'later' || !later.line) throw new Error('稍后返回不对：' + JSON.stringify(later))
const plan = await service.loadPlan()
if (!plan.tasks.some(item => String(item.label || '').indexOf('稍后：') === 0)) throw new Error('稍后未写入计划任务')
if (!plan.adjustments.some(item => item.source === 'today')) throw new Error('稍后未记录计划调整')

// 2. 跳过：当天不再出现，并记录原因
const skip = await service.recordTodayFeedback({ id: task.id, mode: 'skip', reason: '没时间' })
if (!skip.ok || skip.mode !== 'skip') throw new Error('跳过返回不对')
const after = await service.todaySnapshot()
if (after.tasks.some(item => item.id === task.id)) throw new Error('跳过后任务仍在今天列表')
if (!(after.progress.skippedToday >= 1)) throw new Error('skippedToday 未累加')
const planAfter = await service.loadPlan()
if (!planAfter.adjustments.some(item => String(item.reason || '').indexOf('今天跳过：') === 0)) throw new Error('跳过未记录原因')

// 3. 再次跳过同一任务不重复计数
await service.recordTodayFeedback({ id: task.id, mode: 'skip', reason: '不会' })
const again = await service.todaySnapshot()
if (again.progress.skippedToday !== after.progress.skippedToday) throw new Error('重复跳过被重复计数')

// 4. 未知任务 id 报错
await expectError('not-found', () => service.recordTodayFeedback({ id: 'no-such-task', mode: 'later' }))

console.log(JSON.stringify({ ok: true, task: task.id, skipped: again.progress.skippedToday, planTasks: plan.tasks.length }))
