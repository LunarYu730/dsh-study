import fs from 'node:fs/promises'
import path from 'node:path'
import { createStudyService } from '../lib/service.js'

const quiet = { info () {}, warn () {} }
const root = process.argv[2]
await fs.mkdir(path.join(root, 'in'), { recursive: true })
const wordsFile = path.join(root, 'in', 'words.txt')
const questionsFile = path.join(root, 'in', 'questions.json')
const notesFile = path.join(root, 'in', 'notes.md')
const badFile = path.join(root, 'in', 'missing.pdf')
await fs.writeFile(wordsFile, 'apple\t苹果\nbanana\t香蕉\ncherry\t樱桃\n', 'utf8')
await fs.writeFile(questionsFile, JSON.stringify([{ stem: '导入测试题 1+1=?', answer: '2', subject: 'cs', point: '测试点' }]), 'utf8')
await fs.writeFile(notesFile, '# 讲义\n\n第一章 测试内容', 'utf8')

const service = createStudyService({ logger: quiet, config: { libraryRoot: path.join(root, 'lib') } })

const preview = await service.importCenter({ items: [{ path: wordsFile }, { path: questionsFile }, { path: notesFile }, { path: badFile }], subject: 'cs' })
if (!preview.ok || preview.dryRun !== true) throw new Error('预览未 ok')
if (preview.total !== 4) throw new Error('预览条数不对：' + preview.total)
const kinds = preview.items.map(item => item.kind)
for (const wanted of ['words', 'questions', 'resource']) {
  if (!kinds.includes(wanted)) throw new Error('缺类型 ' + wanted + '：' + JSON.stringify(kinds))
}
if (preview.items[3].status !== 'error') throw new Error('坏路径应标 error')
if (preview.importable !== 3) throw new Error('可导入数不对：' + preview.importable)
const questionRow = preview.items[1]
if (!questionRow.detail || questionRow.detail.valid !== 1) throw new Error('题目预览不对：' + JSON.stringify(questionRow.detail))

const applied = await service.importCenter({ items: [{ path: wordsFile }, { path: questionsFile }, { path: notesFile }], subject: 'cs', apply: true })
if (!applied.ok || applied.dryRun !== false) throw new Error('导入未 ok')
if (applied.imported !== 3) throw new Error('导入数不对：' + applied.imported + ' / ' + JSON.stringify(applied.items.map(item => item.result)))

const words = await service.listWords({ limit: 50, deck: 'all' })
if (!words.items.some(item => item.word === 'apple')) throw new Error('单词未入库')
const bank = await service.listQuestions({ limit: 10 })
if (!bank.items.some(item => String(item.stem || '').indexOf('导入测试题') >= 0)) throw new Error('题目未入库')
const resources = await service.listResources({})
if (!resources.items.some(item => String(item.title || '').indexOf('notes') >= 0)) throw new Error('资料未入库：' + JSON.stringify(resources.items.map(item => item.title)))

console.log(JSON.stringify({ ok: true, preview: preview.total, imported: applied.imported, kinds }))
