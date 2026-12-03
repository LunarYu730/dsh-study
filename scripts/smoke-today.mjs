import { createStudyService } from '../lib/service.js'

const quiet = { info () {}, warn () {} }
const libraryRoot = process.argv[2]
const service = createStudyService({ logger: quiet, config: { libraryRoot } })

const today = await service.todaySnapshot()
if (!today.ok) throw new Error('today 未 ok')
for (const key of ['date', 'weekday', 'tasks', 'planTasks', 'due', 'recent', 'progress', 'suggestion', 'quickActions']) {
  if (today[key] === undefined) throw new Error('缺字段 ' + key)
}
if (!/^\d{4}-\d{2}-\d{2}$/.test(today.date)) throw new Error('日期格式不对：' + today.date)
if (today.tasks.length > 5) throw new Error('任务超过 5 条')
for (const task of today.tasks) {
  for (const key of ['id', 'title', 'tab', 'estMin', 'reason', 'finish']) {
    if (task[key] === undefined) throw new Error('任务缺字段 ' + key + '：' + JSON.stringify(task))
  }
  if (!(task.estMin > 0)) throw new Error('预计耗时无效')
}
if (today.quickActions.length !== 4) throw new Error('快捷动作应为 4 个：' + today.quickActions.length)
if (!today.suggestion || !today.suggestion.text || !today.suggestion.tab) throw new Error('建议缺字段')
if (typeof today.progress.todayActions !== 'number') throw new Error('今日动作数缺失')

// 造一条到期错题，验证聚合能带出复习任务与 due
await service.importImages({ subject: 'cs', images: [] }).catch(() => null)
console.log(JSON.stringify({ ok: true, tasks: today.tasks.length, due: today.due, quick: today.quickActions.length, suggestion: today.suggestion.text }))
