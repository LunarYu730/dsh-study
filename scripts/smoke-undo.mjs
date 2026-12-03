/**
 * smoke：批量撤销 + 操作记录（UX13/UX18）。
 * argv[2] 是临时 libraryRoot；只读写这个临时档案，不碰真实题库数据。
 */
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

// 造 3 条错题：直接写 mistakes.jsonl（图片归档需要真图，这一层只测批量删除 / 撤销）
const profileDir = path.join(process.env.DSH_HOME, 'dsh-study', 'profiles', 'author')
fs.mkdirSync(profileDir, { recursive: true })
const seeded = [1, 2, 3].map(index => ({
  id: 'm_undo_' + index,
  subject: 'cs',
  point: '批量撤销',
  stem: '撤销测试错题 ' + index,
  studentAnswer: 'x',
  rightAnswer: 'y',
  verdict: 'marked-wrong',
  errorReason: 'concept',
  status: 'done',
  createdAt: '2026-12-04T00:00:00.000Z',
}))
fs.writeFileSync(path.join(profileDir, 'mistakes.jsonl'), seeded.map(row => JSON.stringify(row)).join('\n') + '\n', 'utf8')

// 1. 3 条错题批量删除 → 1 条操作记录 → 撤销后原样恢复
const deleted = await service.batchRecords({ kind: 'mistakes', ids: seeded.map(row => row.id), action: 'delete' })
if (!deleted.ok || deleted.removed !== 3) throw new Error('批量删除失败：' + JSON.stringify(deleted))
if (!deleted.operationId) throw new Error('批量删除没有返回 operationId')
let ops = await service.listOperations({ limit: 20 })
if (ops.total !== 1 || ops.items.length !== 1) throw new Error('操作记录数量不对：' + JSON.stringify(ops))
const first = ops.items[0]
if (first.id !== deleted.operationId) throw new Error('操作记录 id 与 operationId 不一致')
if (first.kind !== 'mistakes' || first.action !== 'delete' || first.count !== 3 || first.undone !== false) {
  throw new Error('操作记录字段不对：' + JSON.stringify(first))
}
if (!first.at) throw new Error('操作记录缺少 at')
const gone = await service.listMistakes({ limit: 20 })
if (gone.items.some(row => String(row.id).startsWith('m_undo_'))) throw new Error('删除后仍能查到错题')

const undone = await service.undoOperation({ id: deleted.operationId })
if (!undone.ok || undone.restored !== 3 || undone.kind !== 'mistakes' || undone.action !== 'delete') {
  throw new Error('撤销失败：' + JSON.stringify(undone))
}
const back = await service.listMistakes({ limit: 20 })
const backRows = back.items.filter(row => String(row.id).startsWith('m_undo_'))
if (backRows.length !== 3) throw new Error('撤销后错题没回来：' + JSON.stringify(backRows.map(row => row.id)))
const kept = backRows.find(row => row.id === 'm_undo_1')
if (!kept || kept.stem !== '撤销测试错题 1' || kept.status !== 'done') throw new Error('恢复的行内容不对：' + JSON.stringify(kept))

ops = await service.listOperations({ limit: 20 })
if (ops.items[0].undone !== true || !ops.items[0].undoneAt) throw new Error('操作记录未标记 undone：' + JSON.stringify(ops.items[0]))
await expectError('already-undone', () => service.undoOperation({ id: deleted.operationId }))
await expectError('not-found', () => service.undoOperation({ id: 'op_不存在' }))

// 2. 2 道题批量改生命周期 disabled → 撤销回到批量前
const added = await service.addQuestions({
  subject: 'cs',
  items: [
    { stem: '撤销测试题 A', point: '批量撤销', answer: '1', kind: 'choice', options: ['1', '2'] },
    { stem: '撤销测试题 B', point: '批量撤销', answer: '2', kind: 'choice', options: ['1', '2'] },
  ],
})
const bankIds = added.ids || []
if (bankIds.length !== 2) throw new Error('造题失败：' + JSON.stringify(added))
const beforeBank = await service.listQuestions({ limit: 50 })
const beforeLifecycle = new Map(beforeBank.items.filter(item => bankIds.includes(item.id)).map(item => [item.id, item.lifecycle || null]))
const marked = await service.batchRecords({ kind: 'questions', ids: bankIds, action: 'status', status: 'disabled' })
if (!marked.ok || marked.changed !== 2) throw new Error('批量停用失败：' + JSON.stringify(marked))
if (!marked.operationId) throw new Error('批量停用没有返回 operationId')
const disabledBank = await service.listQuestions({ limit: 50 })
const disabledRows = disabledBank.items.filter(item => bankIds.includes(item.id))
if (disabledRows.length !== 2 || disabledRows.some(item => item.lifecycle !== 'disabled')) {
  throw new Error('批量停用没生效：' + JSON.stringify(disabledRows.map(item => item.lifecycle)))
}

const undoneStatus = await service.undoOperation({ id: marked.operationId })
if (!undoneStatus.ok || undoneStatus.restored !== 2) throw new Error('撤销生命周期失败：' + JSON.stringify(undoneStatus))
const afterBank = await service.listQuestions({ limit: 50 })
for (const id of bankIds) {
  const item = afterBank.items.find(row => row.id === id)
  if (!item) throw new Error('撤销后题目丢了：' + id)
  const want = beforeLifecycle.get(id)
  if ((item.lifecycle || null) !== want) throw new Error('生命周期没恢复：' + id + ' 实际 ' + item.lifecycle + ' 期望 ' + want)
}

const finalOps = await service.listOperations({ limit: 20 })
console.log(JSON.stringify({
  ok: true,
  operations: finalOps.total,
  deleteRestored: undone.restored,
  statusRestored: undoneStatus.restored,
  undoFlags: finalOps.items.map(item => item.undone),
}, null, 2))
