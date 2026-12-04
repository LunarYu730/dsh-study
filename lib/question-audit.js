/**
 * 题库审计：四级查重 + 独立核验（结构/来源/质量/分科）+ C 语言编译运行。
 * 只读审计，不修改题目；结果保留通过项/失败项/证据，供审核与报告使用。
 */
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { evaluateQuestionQuality, missingSourceEvidence, normalizeSourceEvidence } from './question-quality.js'

const run = promisify(execFile)

export function normalizeForHash (text) {
  return String(text || '')
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .replace(/[，。！？；：、“”‘’（）()【】\[\]《》<>.,!?;:'"`~@#$%^&*_+=|\\/\-—…·]/g, '')
    .toLowerCase()
}

export function fingerprintOf (question) {
  const basis = normalizeForHash(question && question.stem) + '|' + normalizeForHash(question && question.passage).slice(0, 200)
  return crypto.createHash('sha256').update(basis).digest('hex').slice(0, 32)
}

function grams (text, size = 2) {
  const value = normalizeForHash(text)
  const set = new Set()
  if (value.length < size) { if (value !== '') set.add(value); return set }
  for (let i = 0; i <= value.length - size; i += 1) set.add(value.slice(i, i + size))
  return set
}

function jaccard (a, b) {
  if (a.size === 0 || b.size === 0) return 0
  let shared = 0
  for (const item of a) if (b.has(item)) shared += 1
  return shared / (a.size + b.size - shared)
}

function dice (a, b) {
  if (a.size === 0 || b.size === 0) return 0
  let shared = 0
  for (const item of a) if (b.has(item)) shared += 1
  return (2 * shared) / (a.size + b.size)
}

function tokens (text) {
  const value = String(text || '').toLowerCase()
  const words = value.match(/[a-z]{3,}/g) || []
  const cn = normalizeForHash(value)
  const set = new Set(words)
  for (let i = 0; i <= cn.length - 2; i += 1) set.add(cn.slice(i, i + 2))
  return set
}

function cosine (a, b) {
  if (a.size === 0 || b.size === 0) return 0
  let shared = 0
  for (const item of a) if (b.has(item)) shared += 1
  return shared / Math.sqrt(a.size * b.size)
}

function paperTexts (papers) {
  const rows = []
  for (const paper of Array.isArray(papers) ? papers : []) {
    const title = String(paper && (paper.title || paper.id) || '')
    const sections = paper && Array.isArray(paper.sections) ? paper.sections : []
    for (const section of sections) {
      const items = section && Array.isArray(section.items) ? section.items : []
      for (const item of items) {
        const stem = String(item && (item.stem || item.question || '') || '')
        if (stem.trim() !== '') rows.push({ paperId: paper.id, title, stem })
      }
    }
  }
  return rows
}

/** 四级查重：返回命中级别、匹配题和分数，不删除题目。 */
export function classifyDuplicate (candidate, existingRows = [], papers = []) {
  const stem = candidate && candidate.stem ? candidate.stem : ''
  const key = fingerprintOf(candidate)
  const g2 = grams(stem, 2)
  const g3 = grams(stem, 3)
  const tok = tokens(stem)
  const hits = []
  for (const row of existingRows) {
    if (!row || !row.stem) continue
    if (String(row.id) === String(candidate.id)) continue
    const otherKey = row.hash || fingerprintOf(row)
    if (otherKey === key) { hits.push({ level: 1, id: row.id, stem: String(row.stem).slice(0, 80), score: 1 }); continue }
    const otherG2 = grams(row.stem, 2)
    const otherG3 = grams(row.stem, 3)
    const j3 = jaccard(g3, otherG3)
    const j2 = jaccard(g2, otherG2)
    const d3 = dice(g3, otherG3)
    const d2 = dice(g2, otherG2)
    const score2 = Math.max(j3, j2, d3, d2)
    if (j3 >= 0.62 || j2 >= 0.86 || d2 >= 0.84 || d3 >= 0.72) { hits.push({ level: 2, id: row.id, stem: String(row.stem).slice(0, 80), score: Number(score2.toFixed(3)) }); continue }
    const sim = cosine(tok, tokens(row.stem))
    if (sim >= 0.9) hits.push({ level: 3, id: row.id, stem: String(row.stem).slice(0, 80), score: Number(sim.toFixed(3)) })
  }
  const used = paperTexts(papers)
  for (const item of used) {
    if (fingerprintOf({ stem: item.stem }) === key || normalizeForHash(item.stem) === normalizeForHash(stem)) {
      hits.push({ level: 4, paperId: item.paperId, title: item.title, stem: String(item.stem).slice(0, 80), score: 1 })
    }
  }
  return { key, hits, maxLevel: hits.reduce((max, hit) => Math.max(max, hit.level), 0) }
}

export function dedupeReport (questions = [], papers = []) {
  const items = []
  const byLevel = { 1: 0, 2: 0, 3: 0, 4: 0 }
  for (let i = 0; i < questions.length; i += 1) {
    const row = questions[i]
    const result = classifyDuplicate(row, questions.slice(0, i), papers)
    if (result.maxLevel > 0) {
      byLevel[result.maxLevel] += 1
      items.push({ id: row.id, subject: row.subject, point: row.point, stem: String(row.stem).slice(0, 100), maxLevel: result.maxLevel, hits: result.hits.slice(0, 3) })
    }
  }
  return { ok: true, total: questions.length, duplicated: items.length, byLevel, items: items.slice(0, 200) }
}

function extractCCode (question) {
  const text = String(question && question.stem || '')
  const fenced = text.match(/```(?:c|C)?\s*([\s\S]*?)```/)
  if (fenced) return fenced[1].trim()
  // 未用 ```c 包裹时无法判断代码结束位置，不能把题干中文当 C 源码编译
  return ''
}

async function compileAndRunC (question) {
  const code = extractCCode(question)
  const env = question && question.code && typeof question.code === 'object' ? question.code : {}
  const inputs = Array.isArray(env.inputs) ? env.inputs : []
  if (code === '') return { status: 'skip', name: 'C 编译运行', detail: '题干中未找到可编译代码（需 ```c 代码块或 #include 起）' }
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-study-c-'))
  const source = path.join(dir, 'main.c')
  const exe = path.join(dir, 'main.exe')
  try {
    await fs.writeFile(source, code, 'utf8')
    const standard = (env.standard || 'C99').replace(/[^A-Za-z0-9]/g, '')
    const gcc = process.env.DSH_STUDY_GCC || 'gcc'
    await run(gcc, ['-std=' + standard.toLowerCase(), source, '-o', exe], { timeout: 30000, windowsHide: true })
    const results = []
    for (const input of inputs.slice(0, 5)) {
      const stdin = String(input.stdin === undefined ? '' : input.stdin)
      const expected = String(input.expected === undefined ? '' : input.expected).trim()
      const out = await run(exe, [], { input: stdin, timeout: 10000, windowsHide: true, maxBuffer: 2 * 1024 * 1024 })
      const actual = String(out.stdout || '').trim()
      results.push({ stdin, expected, actual, pass: actual === expected })
    }
    const failed = results.filter(item => !item.pass)
    return { status: failed.length === 0 ? 'pass' : 'fail', name: 'C 编译运行', detail: results.length === 0 ? '编译通过（无测试用例）' : (results.length - failed.length) + '/' + results.length + ' 用例通过', evidence: results }
  } catch (error) {
    return { status: 'fail', name: 'C 编译运行', detail: String(error && (error.stderr || error.message) || error).slice(0, 500) }
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

function structureCheck (q) {
  const issues = []
  if (!String(q.stem || '').trim()) issues.push('题干为空')
  if (Array.isArray(q.options) && q.options.length > 0) {
    if (q.options.length < 2) issues.push('选项少于 2 个')
    if (!String(q.answer || '').trim()) issues.push('缺少答案')
    const dup = new Set()
    for (const opt of q.options) { const k = normalizeForHash(opt); if (dup.has(k)) issues.push('选项重复：' + String(opt).slice(0, 20)); dup.add(k) }
  }
  if (!String(q.analysis || '').trim()) issues.push('缺少解析')
  if (!String(q.point || '').trim()) issues.push('缺少知识点')
  return { status: issues.length === 0 ? 'pass' : 'fail', name: '题干/选项/答案/解析结构', detail: issues.length === 0 ? '结构完整' : issues.join('；') }
}

export async function auditQuestion (question, options = {}) {
  const checks = []
  checks.push(structureCheck(question))
  const sourceType = String(question.sourceType || 'unknown')
  const evidence = normalizeSourceEvidence(question.sourceMeta && question.sourceMeta.evidence ? question.sourceMeta.evidence : question.sourceVerify && question.sourceVerify.evidence)
  if (sourceType === 'official_exam') {
    const missing = missingSourceEvidence(evidence)
    checks.push({ status: missing.length === 0 ? 'pass' : 'fail', name: '官方真题来源证据', detail: missing.length === 0 ? '机构/年份/标题/URL 或文件齐全' : ('缺少：' + missing.join('、')) })
  } else {
    checks.push({ status: 'pass', name: '来源类型', detail: '来源类型：' + sourceType + '（非官方真题，不需要官方证据）' })
  }
  const quality = evaluateQuestionQuality(question, { passageMap: options.passageMap || new Map(), rows: options.rows || [] })
  checks.push({ status: quality.ok ? 'pass' : 'fail', name: '内容质量闸门（' + (quality.label || quality.kind || '通用') + '）', detail: (quality.text || '') + ((quality.issues || []).length ? '；问题：' + quality.issues.map(item => item.message || item.code).join('；') : '') })
  const dup = classifyDuplicate(question, options.existingRows || [], options.papers || [])
  checks.push({ status: dup.maxLevel === 0 ? 'pass' : (dup.maxLevel >= 2 ? 'fail' : 'warn'), name: '四级查重', detail: dup.maxLevel === 0 ? '未命中重复' : ('命中 ' + dup.maxLevel + ' 级：' + dup.hits.map(hit => (hit.level + '级 ' + (hit.id || hit.paperId) + ' ' + hit.stem)).join('；').slice(0, 400)) })
  if (question.code || /#include|```c/i.test(String(question.stem || ''))) checks.push(await compileAndRunC(question))
  const failed = checks.filter(item => item.status === 'fail')
  const warned = checks.filter(item => item.status === 'warn')
  return { id: question.id, subject: question.subject, point: question.point, verdict: failed.length === 0 ? (warned.length === 0 ? 'pass' : 'warn') : 'fail', checks }
}

export async function runBankAudit ({ questions = [], papers = [], passageMap = new Map() } = {}) {
  const rows = Array.isArray(questions) ? questions : []
  const results = []
  for (const row of rows) results.push(await auditQuestion(row, { passageMap, existingRows: rows, papers }))
  const summary = { total: results.length, pass: 0, warn: 0, fail: 0 }
  for (const item of results) summary[item.verdict] += 1
  return { ok: true, summary, items: results }
}