import fs from 'node:fs/promises'
import path from 'node:path'

export async function ensureDir (dir) {
  await fs.mkdir(dir, { recursive: true })
}

export async function readJson (file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return fallback
    throw error
  }
}

export async function writeJson (file, value) {
  await ensureDir(path.dirname(file))
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`
  await fs.writeFile(temp, JSON.stringify(value, null, 2) + '\n', 'utf8')
  await fs.rename(temp, file)
}

/** 读 JSONL：跳过空行与撕裂行，不让一行坏数据带崩索引。 */
export async function readJsonl (file) {
  let text
  try {
    text = await fs.readFile(file, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
  const rows = []
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (trimmed === '') continue
    try {
      rows.push(JSON.parse(trimmed))
    } catch {
      // 撕裂行：跳过
    }
  }
  return rows
}

/** 整份重写 JSONL（临时文件 + rename，读方永远看到完整文件）。 */
export async function writeJsonl (file, rows) {
  await ensureDir(path.dirname(file))
  const body = rows.map(row => JSON.stringify(row)).join('\n')
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`
  await fs.writeFile(temp, rows.length === 0 ? '' : body + '\n', 'utf8')
  await fs.rename(temp, file)
}

export async function appendJsonl (file, row) {
  await ensureDir(path.dirname(file))
  await fs.appendFile(file, JSON.stringify(row) + '\n', 'utf8')
}
