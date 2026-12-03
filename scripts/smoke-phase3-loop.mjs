import fs from 'node:fs/promises'
import path from 'node:path'
import { createStudyService } from '../lib/service.js'

const quiet = { info () {}, warn () {} }
const root = process.argv[2]
await fs.mkdir(path.join(root, 'in'), { recursive: true })
const png = path.join(root, 'in', 'q.png')
await fs.writeFile(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64'))
const service = createStudyService({ logger: quiet, config: { libraryRoot: path.join(root, 'lib') } })

// 造一条可复测错题
const imported = await service.importImages({ subject: 'cs', images: [{ path: png }] })
const record = (imported.items || imported.results || [])[0]
if (!record || !record.id) throw new Error('造错题失败：' + JSON.stringify(imported))
await service.updateMistake({ id: record.id, stem: '1+1 等于几', answer: '2', analysis: '基础加法', status: 'done', point: '测试点' })

// 1. 抽题
const retest = await service.startRetest({ count: 1 })
if (!retest.ok || retest.items.length !== 1) throw new Error('抽题不对：' + JSON.stringify(retest))
if (retest.items[0].stem !== '1+1 等于几') throw new Error('题面不对：' + retest.items[0].stem)

// 2. 答对推进 / 答错记为 again
const good = await service.gradeRetest({ id: record.id, correct: true })
if (!good.ok || good.stage < 1) throw new Error('答对未推进：' + JSON.stringify(good))
const again = await service.gradeRetest({ id: record.id, correct: false })
if (!again.ok || !again.line) throw new Error('答错返回不对')

// 3. 测评补救：生成两条计划任务
const remediate = await service.remediateAssessment({ subject: 'cs', point: '测试点' })
if (!remediate.ok || remediate.tasks.length !== 2) throw new Error('补救任务不对：' + JSON.stringify(remediate))
const plan = await service.loadPlan()
if (!plan.tasks.some(item => String(item.label || '').indexOf('补救：') === 0)) throw new Error('补救未写入计划')
if (!plan.adjustments.some(item => item.source === 'remediate')) throw new Error('补救未记录调整')

// 4. 没有可复测错题时给明确错误
await service.updateMistake({ id: record.id, status: 'pending' })
let code = ''
try { await service.startRetest({ count: 1 }) } catch (error) { code = error && error.code }
if (code !== 'no-items') throw new Error('空复测应报 no-items，实际：' + code)

console.log(JSON.stringify({ ok: true, retest: retest.count, stage: good.stage, tasks: remediate.tasks.length }))
