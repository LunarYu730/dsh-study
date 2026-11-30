/**
 * 通用记录层：assessments / papers / words / resources / cards 都是 JSONL。
 * 只做「读整表—改一行—整表原子写回」，行数在备考场景是几千级，够用。
 */
import { readJsonl, writeJsonl } from './store.js'
import { dayParts } from './library.js'

export function makeId (prefix, rows) {
  const day = dayParts(new Date()).yyyymmdd.replace(/-/g, '')
  const pattern = new RegExp('^' + prefix + '_' + day + '_(\\d+)$')
  let max = 0
  for (const row of rows) {
    const match = pattern.exec(String(row && row.id ? row.id : ''))
    if (match) max = Math.max(max, Number(match[1]))
  }
  return prefix + '_' + day + '_' + String(max + 1).padStart(3, '0')
}

export async function listRows (file) {
  return readJsonl(file)
}

export async function addRow (file, row) {
  const rows = await readJsonl(file)
  rows.push(row)
  await writeJsonl(file, rows)
  return row
}

export async function patchRow (file, id, patch) {
  const rows = await readJsonl(file)
  const index = rows.findIndex(row => row && row.id === id)
  if (index < 0) return null
  const next = { ...rows[index], ...patch, updatedAt: new Date().toISOString() }
  rows[index] = next
  await writeJsonl(file, rows)
  return next
}

/** 只保留白名单字段，避免把调用方的野字段写进索引。 */
export function pick (source, keys) {
  const out = {}
  for (const key of keys) {
    if (source && Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined) {
      out[key] = source[key]
    }
  }
  return out
}

export function numberOr (value, fallback) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

export function isoDay (offsetDays) {
  return dayParts(new Date(Date.now() + (offsetDays || 0) * 86400000)).yyyymmdd
}
