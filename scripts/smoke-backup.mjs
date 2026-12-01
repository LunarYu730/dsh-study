import fs from 'node:fs/promises'
import { createStudyService } from '../lib/service.js'
import { readZip } from '../lib/docx.js'

const quiet = { info() {}, warn() {} }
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

// 1. 造数据：题/词/卡/测评/卷/计划
const q1 = await service.addQuestions({
  subject: 'cs', source: { note: '备份演练' },
  items: [
    { stem: 'backup 题 1：备份演练题干一', answer: 'A', analysis: 'x', kind: 'choice', point: 'bp' },
    { stem: 'backup 题 2：备份演练题干二', answer: 'B', analysis: 'y', kind: 'choice', point: 'bp' },
  ],
})
await service.addWords({ words: [{ word: 'backup', meaning: '备份' }] })
await service.addCard({ subject: 'cs', point: 'bp', title: '备份卡', body: '备份卡正文' })
await service.addAssessment({ subject: 'cs', kind: 'mini', items: [{ type: 'choice', score: 8, full: 10 }] })
await service.savePaper({ subject: 'cs', kind: 'chapter', title: '备份卷', sections: [{ name: '一、选择', items: [{ no: 1 }] }] })
await service.adjustPlan({ addTasks: [{ label: '备份前任务', subject: 'cs' }], reason: '演练' })

// 2. 导出并核对 zip 内容（必须包含题库 questions.jsonl）
const exp = await service.exportBackup()
const zipBuffer = await fs.readFile(exp.abs)
const entries = readZip(zipBuffer)
const names = new Set(entries.map(entry => entry.name))
for (const want of ['manifest.json', 'dsh-study/profile.json', 'dsh-study/plans.json', 'dsh-study/questions.jsonl', 'dsh-study/words.jsonl', 'dsh-study/cards.jsonl', 'dsh-study/assessments.jsonl', 'dsh-study/papers.jsonl']) {
  if (!names.has(want)) throw new Error('备份缺少 ' + want)
}
const manifest = JSON.parse(entries.find(entry => entry.name === 'manifest.json').data.toString('utf8'))
if (manifest.profile !== 'author') throw new Error('manifest 档案不对：' + manifest.profile)

// 3. 破坏：删一题（删除前应自动备份）、加一题、加一条计划任务
const removed = await service.removeQuestion({ id: q1.ids[0] })
const delBackupStat = await fs.stat(removed.backup).catch(() => null)
if (!removed.backup || !delBackupStat || !delBackupStat.isFile()) throw new Error('删除前没有自动备份：' + JSON.stringify(removed))
const extra = await service.addQuestions({ subject: 'cs', items: [{ stem: 'backup 破坏后新增题', answer: 'A', analysis: 'z', kind: 'choice' }] })
await service.adjustPlan({ addTasks: [{ label: '破坏任务', subject: 'cs' }], reason: '演练破坏' })
const broken = await service.listQuestions({})
if (broken.total !== 2) throw new Error('破坏后题数应为 2（2-1+1），实际 ' + broken.total)

// 4. 恢复：数据回到导出时刻
const rest = await service.restoreBackup({ file: exp.file })
if (!rest.files.includes('questions.jsonl')) throw new Error('恢复清单缺 questions.jsonl：' + JSON.stringify(rest.files))
if (rest.restored < 7) throw new Error('恢复文件数不对：' + JSON.stringify(rest))
const after = await service.listQuestions({})
const ids = after.items.map(row => row.id)
if (after.total !== 2) throw new Error('恢复后题数应为 2，实际 ' + after.total)
if (!ids.includes(q1.ids[0]) || ids.includes(extra.ids[0])) throw new Error('恢复后题目集合不对：' + ids.join(','))
const words = await service.listWords({})
if (words.total !== 1) throw new Error('恢复后词数不对：' + words.total)
const planAfter = await service.loadPlan()
if (planAfter.tasks.some(task => task.label === '破坏任务')) throw new Error('破坏任务没有被回滚')
if (!planAfter.tasks.some(task => task.label === '备份前任务')) throw new Error('备份前任务丢失')
const papers = await service.listPapers({})
if (papers.total !== 1) throw new Error('恢复后卷数不对：' + papers.total)

// 5. 错误分支
await expectError('missing-file', () => service.restoreBackup({}))
await expectError('no-file', () => service.restoreBackup({ file: '备份/dsh-study-backup-不存在.zip' }))
await expectError('outside-library', () => service.restoreBackup({ file: '../dsh-study-backup-escape.zip' }))
await expectError('not-a-backup', () => service.restoreBackup({ file: '备份/别的.zip' }))

console.log(JSON.stringify({
  backup: { file: exp.file, bytes: zipBuffer.length, entries: entries.length, hasQuestions: names.has('dsh-study/questions.jsonl') },
  deleteAutoBackup: !!removed.backup,
  brokenTotal: broken.total,
  restored: { files: rest.restored, questionsAfter: after.total, wordsAfter: words.total, papersAfter: papers.total },
  planRolledBack: true,
  errorBranches: ['missing-file', 'no-file', 'outside-library', 'not-a-backup'].join(','),
}, null, 2))
