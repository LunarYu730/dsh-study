/**
 * 资料解析：文本 / Word(docx) / PDF / 图片(Windows OCR)。
 * 只做结构化抽取，不生成内容；解析失败返回明确错误码，不编造正文。
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { unzipSync } from 'fflate'

const run = promisify(execFile)
const MAX_BYTES = 30 * 1024 * 1024
const MAX_BLOCKS = 3000
const MAX_TEXT = 400000
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..')

export class ParseError extends Error {
  constructor (code, message, status = 400) {
    super(message)
    this.name = 'ParseError'
    this.code = code
    this.status = status
  }
}

function decodeXml (text) {
  return String(text)
    .replace(/<w:tab\s*\/>/g, '\t')
    .replace(/<w:br\s*\/>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
}

function normalizeBlocks (blocks) {
  const out = []
  let total = 0
  for (const block of blocks) {
    if (!block) continue
    const text = String(block.text || '').replace(/\r/g, '').trim()
    if (text === '') continue
    if (out.length >= MAX_BLOCKS || total >= MAX_TEXT) break
    out.push({ ...block, text })
    total += text.length
  }
  return out
}

function parseDocx (buffer) {
  let files
  try { files = unzipSync(new Uint8Array(buffer)) } catch { throw new ParseError('bad-docx', '不是有效的 .docx 文件（解压失败）', 400) }
  const entry = files['word/document.xml']
  if (!entry) throw new ParseError('bad-docx', '.docx 缺少 word/document.xml', 400)
  const xml = new TextDecoder('utf-8').decode(entry)
  const blocks = []
  const tableRe = /<w:tbl[\s\S]*?<\/w:tbl>/g
  const tables = []
  let tableMatch
  while ((tableMatch = tableRe.exec(xml)) !== null) {
    const rows = []
    const rowRe = /<w:tr[\s\S]*?<\/w:tr>/g
    let rowMatch
    while ((rowMatch = rowRe.exec(tableMatch[0])) !== null) {
      const cells = []
      const cellRe = /<w:tc[\s\S]*?<\/w:tc>/g
      let cellMatch
      while ((cellMatch = cellRe.exec(rowMatch[0])) !== null) cells.push(decodeXml(cellMatch[0]).replace(/\s+/g, ' ').trim())
      if (cells.some(Boolean)) rows.push(cells)
    }
    if (rows.length > 0) tables.push(rows)
  }
  const bodyXml = xml.replace(tableRe, '')
  const paraRe = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g
  let match
  while ((match = paraRe.exec(bodyXml)) !== null) {
    const para = match[0]
    const text = decodeXml(para).replace(/[ \t]+/g, ' ').trim()
    if (text === '') continue
    const style = (para.match(/<w:pStyle w:val="([^"]+)"/) || [])[1] || ''
    const levelMatch = style.match(/^Heading\s*(\d)/i)
    if (levelMatch) blocks.push({ type: 'heading', level: Number(levelMatch[1]), text })
    else blocks.push({ type: 'paragraph', text })
  }
  tables.forEach((rows, index) => {
    blocks.push({ type: 'table', index, rows })
  })
  const normalized = normalizeBlocks(blocks)
  return {
    kind: 'docx',
    blocks: normalized,
    meta: { blocks: normalized.length, tables: tables.length, chars: normalized.reduce((sum, b) => sum + b.text.length, 0) },
  }
}

async function parsePdf (absPath) {
  const python = process.env.DSH_STUDY_PYTHON || 'python'
  const script = path.join(REPO_ROOT, 'scripts', 'pdf_text.py')
  let stdout = ''
  try {
    const result = await run(python, [script, absPath], { maxBuffer: 32 * 1024 * 1024, timeout: 120000, windowsHide: true })
    stdout = String(result.stdout || '')
  } catch (error) {
    const message = String(error && (error.stderr || error.message) || error)
    if (/ENOENT|not found/i.test(message)) throw new ParseError('pdf-parser-missing', '未找到 PDF 解析器：需要 Python + PyMuPDF（pip install pymupdf）', 503)
    throw new ParseError('pdf-parse-failed', 'PDF 解析失败：' + message.slice(-300), 422)
  }
  let data
  try { data = JSON.parse(stdout) } catch { throw new ParseError('pdf-parse-failed', 'PDF 解析器返回了非 JSON 结果', 422) }
  if (!data || data.ok !== true) throw new ParseError('pdf-parse-failed', 'PDF 解析失败：' + String(data && data.error || '未知错误').slice(0, 300), 422)
  const blocks = []
  const pages = Array.isArray(data.pages) ? data.pages : []
  for (const page of pages) {
    const text = String(page.text || '').replace(/\r/g, '').trim()
    if (text === '') continue
    blocks.push({ type: 'page', page: Number(page.page) || 0, text })
  }
  const normalized = normalizeBlocks(blocks)
  return {
    kind: 'pdf',
    blocks: normalized,
    meta: { pages: pages.length, blocks: normalized.length, chars: normalized.reduce((sum, b) => sum + b.text.length, 0), engine: 'pymupdf' },
  }
}

async function parseImage (absPath) {
  const powershell = process.env.DSH_STUDY_POWERSHELL || 'powershell'
  const script = path.join(REPO_ROOT, 'scripts', 'win_ocr.ps1')
  let stdout = ''
  try {
    const result = await run(powershell, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, absPath], { maxBuffer: 8 * 1024 * 1024, timeout: 120000, windowsHide: true })
    stdout = String(result.stdout || '')
  } catch (error) {
    const message = String(error && (error.stderr || error.message) || error)
    throw new ParseError('ocr-unavailable', '图片 OCR 不可用（Windows OCR 调用失败）：' + message.slice(-300), 503)
  }
  let data
  try { data = JSON.parse(stdout) } catch { throw new ParseError('ocr-failed', 'OCR 返回了非 JSON 结果', 422) }
  const lines = Array.isArray(data && data.lines) ? data.lines : []
  const text = lines.map(item => String(item.text || '').trim()).filter(Boolean).join('\n')
  if (text.trim() === '') throw new ParseError('ocr-empty', 'OCR 没有识别出文字（图片可能过小或无文字）', 422)
  return { kind: 'image', blocks: normalizeBlocks([{ type: 'paragraph', text }]), meta: { lines: lines.length, engine: 'windows-ocr' } }
}

export async function parseFile (absPath) {
  const resolved = path.resolve(String(absPath || ''))
  if (resolved === '') throw new ParseError('missing-path', '缺少文件路径', 400)
  let stat
  try { stat = await fs.stat(resolved) } catch { throw new ParseError('file-not-found', '读不到文件：' + resolved, 404) }
  if (!stat.isFile()) throw new ParseError('not-a-file', '不是文件：' + resolved, 400)
  if (stat.size > MAX_BYTES) throw new ParseError('too-large', '文件超过 30MB，请拆分后再解析', 413)
  const ext = path.extname(resolved).toLowerCase()
  if (['.txt', '.md', '.markdown', '.csv', '.json', '.log'].includes(ext)) {
    const text = await fs.readFile(resolved, 'utf8')
    const blocks = normalizeBlocks(text.split(/\n{2,}/).map(part => ({ type: 'paragraph', text: part })))
    return { kind: 'text', file: resolved, blocks, meta: { chars: text.length, bytes: stat.size } }
  }
  const buffer = await fs.readFile(resolved)
  if (ext === '.docx') return { ...parseDocx(buffer), file: resolved, bytes: stat.size }
  if (ext === '.pdf') return { ...(await parsePdf(resolved)), file: resolved, bytes: stat.size }
  if (['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif'].includes(ext)) return { ...(await parseImage(resolved)), file: resolved, bytes: stat.size }
  throw new ParseError('unsupported-type', '暂不支持解析 ' + (ext || '无扩展名') + '：支持 txt/md/csv/json/docx/pdf/图片', 415)
}

export async function parsePastedText (text, title = '') {
  const raw = String(text || '')
  if (raw.trim() === '') throw new ParseError('empty-text', '粘贴内容为空', 400)
  const blocks = normalizeBlocks(raw.split(/\n{2,}/).map(part => ({ type: 'paragraph', text: part })))
  return { kind: 'text', title: String(title || ''), blocks, meta: { chars: raw.length } }
}