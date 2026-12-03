import { createStudyService } from '../lib/service.js'

const quiet = { info () {}, warn () {} }
const root = process.argv[2]
const service = createStudyService({ logger: quiet, config: { libraryRoot: root } })

async function expectError (code, fn) {
  try { await fn(); throw new Error('应抛错 ' + code + ' 但没有抛') } catch (error) { if (!error || error.code !== code) throw error }
}

// 题库批量：标记停用 → 导出 → 删除
const added = await service.addQuestions({ subject: 'cs', items: [
  { stem: '批量测试题 A', point: '批量点', answer: '1' },
  { stem: '批量测试题 B', point: '批量点', answer: '2' },
] })
const ids = added.ids
if (ids.length !== 2) throw new Error('造题失败：' + JSON.stringify(added))
const marked = await service.batchRecords({ kind: 'questions', ids, action: 'status', status: 'disabled' })
if (!marked.ok || marked.changed !== 2) throw new Error('批量停用失败：' + JSON.stringify(marked))
const exported = await service.batchRecords({ kind: 'questions', ids, action: 'export' })
if (!exported.ok || exported.count !== 2 || !Array.isArray(exported.items)) throw new Error('批量导出失败')
if (exported.items[0].lifecycle !== 'disabled') throw new Error('导出内容不是最新状态')
const removed = await service.batchRecords({ kind: 'questions', ids, action: 'delete' })
if (!removed.ok || removed.removed !== 2) throw new Error('批量删除失败：' + JSON.stringify(removed))
const bank = await service.listQuestions({ limit: 10 })
if (bank.items.some(item => ids.includes(item.id))) throw new Error('删除后仍能查到题目')

// 资料批量：删除
const resource = await service.addResource({ title: '批量测试资料', subject: 'cs', summary: 'x' })
const delResource = await service.batchRecords({ kind: 'resources', ids: [resource.item.id], action: 'delete' })
if (delResource.removed !== 1) throw new Error('资料批量删除失败')

// 错误分支
await expectError('no-ids', () => service.batchRecords({ kind: 'questions', ids: [], action: 'delete' }))
await expectError('bad-kind', () => service.batchRecords({ kind: 'papers', ids: ['x'], action: 'delete' }))
await expectError('bad-action', () => service.batchRecords({ kind: 'questions', ids, action: 'rename' }))
await expectError('too-many', () => service.batchRecords({ kind: 'questions', ids: Array.from({ length: 101 }, (_, i) => 'q' + i), action: 'export' }))

console.log(JSON.stringify({ ok: true, marked: marked.changed, exported: exported.count, removed: removed.removed }))
