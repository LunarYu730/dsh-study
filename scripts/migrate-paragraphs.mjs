/**
 * 阅读材料分段迁移：把单段长文按句子重新分组为 2–4 段，写回 passages/questions/papers 三处快照。
 * 默认 dry-run，只打印计划；加 --apply 才写盘（写前备份 .bak-paragraph-<ts>）。
 * 用法：node scripts/migrate-paragraphs.mjs [--apply] [--profile author]
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const apply = process.argv.includes('--apply')
const profileIndex = process.argv.indexOf('--profile')
const profileId = profileIndex >= 0 ? String(process.argv[profileIndex + 1] || 'author') : 'author'
const dshHome = path.join(process.env.DSH_HOME || path.join(os.homedir(), '.dsh'), 'dsh-study', 'profiles', profileId)
const files = {
  passages: path.join(dshHome, 'passages.jsonl'),
  questions: path.join(dshHome, 'questions.jsonl'),
  papers: path.join(dshHome, 'papers.jsonl'),
}
const read = (file) => fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line))
const write = (file, rows) => fs.writeFileSync(file, rows.map(row => JSON.stringify(row)).join('\n') + '\n', 'utf8')
const normalize = (text) => String(text || '').replace(/\s+/g, ' ').trim()

function splitSentences (text) {
  // 先把小数/版本号里的句点保护起来，避免 "1.2" 被当成句子结尾
  const guarded = String(text || '').replace(/(\d)\.(\d)/g, '$1<DOT>$2')
  const parts = guarded.match(/[^.!?。！？]+[.!?。！？]+["'”’)]?/g)?.map(item => item.trim()).filter(Boolean) || [guarded.trim()]
  return parts.map(item => item.replace(/<DOT>/g, '.'))
}

function makeParagraphs (text) {
  const sentences = splitSentences(text)
  if (sentences.length < 6) return null
  const target = sentences.length >= 10 ? 3 : 2
  const per = Math.ceil(sentences.length / target)
  const paragraphs = []
  for (let index = 0; index < sentences.length; index += per) {
    paragraphs.push(sentences.slice(index, index + per).join(' '))
  }
  return paragraphs.length >= 2 ? paragraphs : null
}

const passages = read(files.passages)
const questions = read(files.questions)
const papers = read(files.papers)
const replacements = new Map()
const plan = []
for (const row of passages) {
  const text = String(row.text || '')
  if (!text || text.includes('{{') || text.includes('\n\n')) continue
  const words = text.split(/\s+/).filter(Boolean).length
  if (words < 60) continue
  const paragraphs = makeParagraphs(text)
  if (!paragraphs) continue
  const next = paragraphs.join('\n\n')
  if (next === text) continue
  replacements.set(row.id, { oldText: text, newText: next, paragraphs })
  plan.push({ id: row.id, title: row.title, paraCount: paragraphs.length, words })
}

let questionHits = 0
let paperHits = 0
for (const row of questions) {
  const hit = row.passageId && replacements.get(row.passageId)
  if (hit && row.passage === hit.oldText) questionHits += 1
}
for (const paper of papers) {
  for (const subject of paper.sections || []) {
    for (const section of subject.sections || []) {
      for (const question of section.questions || []) {
        const hit = question.passageId && replacements.get(question.passageId)
        if (hit && question.passage === hit.oldText) paperHits += 1
      }
    }
  }
}
const evidenceFailures = []
for (const row of questions) {
  if (!row.passage || !row.evidence || !row.evidence.quote) continue
  const next = replacements.get(row.passageId)?.newText || row.passage
  if (!normalize(next).includes(normalize(row.evidence.quote))) evidenceFailures.push({ id: row.id, quote: String(row.evidence.quote).slice(0, 40) })
}

console.log(JSON.stringify({ dryRun: !apply, profile: profileId, passages: plan, questionRows: questionHits, paperQuestions: paperHits, evidenceFailures: evidenceFailures.slice(0, 5), evidenceFailureCount: evidenceFailures.length }, null, 1))
if (!apply) process.exit(0)
if (plan.length === 0) { console.log('没有需要迁移的阅读材料'); process.exit(0) }
const stamp = Date.now()
for (const [name, file] of Object.entries(files)) fs.copyFileSync(file, file + '.bak-paragraph-' + stamp)
for (const row of passages) {
  const hit = replacements.get(row.id)
  if (!hit) continue
  row.text = hit.newText
  row.paragraphMap = hit.paragraphs.map((text, index) => ({ index: index + 1, text }))
  row.paraCount = hit.paragraphs.length
  row.version = Number(row.version || 1) + 1
  row.updatedAt = new Date().toISOString()
}
for (const row of questions) {
  const hit = replacements.get(row.passageId)
  if (!hit) continue
  if (row.passage === hit.oldText) { row.passage = hit.newText; row.updatedAt = new Date().toISOString() }
}
for (const paper of papers) {
  for (const subject of paper.sections || []) {
    for (const section of subject.sections || []) {
      for (const question of section.questions || []) {
        const hit = replacements.get(question.passageId)
        if (hit && question.passage === hit.oldText) question.passage = hit.newText
      }
    }
  }
}
write(files.passages, passages)
write(files.questions, questions)
write(files.papers, papers)
console.log('APPLIED', JSON.stringify({ passages: plan.length, questions: questionHits, paperQuestions: paperHits, backupStamp: stamp }))