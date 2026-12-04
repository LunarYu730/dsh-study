import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
process.env.DSH_HOME = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-dash-home-'))
const { createStudyService } = await import('../lib/service.js')
const libraryRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-dash-lib-'))
const service = createStudyService({ logger: { info(){}, warn(){} }, config: { libraryRoot } })
const data = await service.dashboard()
if (!data.ok) throw new Error('dashboard 未返回 ok')
if (!Array.isArray(data.subjects) || data.subjects.length !== 4) throw new Error('应返回 4 科：' + JSON.stringify(data.subjects))
if (!Array.isArray(data.activity) || data.activity.length !== 14) throw new Error('活跃度应为 14 天')
if (!data.overallAbility || !data.overallAbility.label) throw new Error('缺少能力等级')
if (data.subjects.some(subject => !subject.ability || !subject.ability.label)) throw new Error('科目缺能力等级')
if (data.subjects.every(subject => subject.ability.key === 'unassessed') && data.overallAbility.key !== 'unassessed') throw new Error('无样本时总体等级应为尚未评估')
if (!Array.isArray(data.activity)) throw new Error('缺少活跃度')
const snap = await service.todaySnapshot()
if (!snap.adaptive || !snap.adaptive.strategy) throw new Error('缺少自适应排序策略')
if (typeof snap.adaptive.urgency !== 'number') throw new Error('adaptive.urgency 非法')
console.log(JSON.stringify({ subjects: data.subjects.length, streak: data.streak, activity: data.activity.length, overall: data.overallAbility.label, tasks: data.tasks.length }, null, 2))