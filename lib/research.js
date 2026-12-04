/**
 * Tavily 联网检索（服务端专用）。
 * - 密钥只从环境变量或 $DSH_HOME/dsh-study/research.json 读取，永不返回给前端/日志。
 * - 两步检索：search 只拿候选（标题/URL/摘要/时间/相关度），extract 只抓入选正文。
 * - 失败重试 3 次指数退避；日调用预算；限流串行队列；断网/超额返回可识别错误码。
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { studyHome } from './paths.js'
import { readJson, writeJson } from './store.js'

export class ResearchError extends Error {
  constructor (code, message, status = 400) {
    super(message)
    this.name = 'ResearchError'
    this.code = code
    this.status = status
  }
}

const DEFAULTS = { enabled: false, dailyBudget: 100, searchDepth: 'basic', minIntervalMs: 1200 }
const RETRYABLE = new Set([429, 500, 502, 503, 504])
let chain = Promise.resolve()
let lastCallAt = 0

function configPath () { return path.join(studyHome(), 'research.json') }
function usagePath () { return path.join(studyHome(), 'research-usage.json') }
function today () { return new Date().toISOString().slice(0, 10) }
function sleep (ms) { return new Promise(resolve => setTimeout(resolve, ms)) }

async function loadConfig () {
  let file = {}
  try { file = await readJson(configPath(), {}) } catch { file = {} }
  const envKey = typeof process.env.TAVILY_API_KEY === 'string' ? process.env.TAVILY_API_KEY.trim() : ''
  const fileKey = file && typeof file.apiKey === 'string' ? file.apiKey.trim() : ''
  return {
    ...DEFAULTS,
    ...((file && typeof file === 'object') ? { enabled: file.enabled !== false, dailyBudget: Number(file.dailyBudget) || DEFAULTS.dailyBudget } : {}),
    apiKey: envKey || fileKey,
    keySource: envKey ? 'env' : (fileKey ? 'file' : null),
  }
}

export async function researchStatus () {
  const config = await loadConfig()
  let usage = { date: today(), calls: 0 }
  try { usage = await readJson(usagePath(), usage) } catch { /* ignore */ }
  if (!usage || usage.date !== today()) usage = { date: today(), calls: 0 }
  const remaining = Math.max(0, config.dailyBudget - Number(usage.calls || 0))
  const configured = Boolean(config.apiKey)
  return {
    ok: true,
    configured,
    keySource: config.keySource,
    enabled: configured && config.enabled === true,
    dailyBudget: config.dailyBudget,
    usedToday: Number(usage.calls || 0),
    remaining,
    available: configured && config.enabled === true && remaining > 0,
    searchDepth: config.searchDepth,
    line: !configured
      ? '未配置 TAVILY_API_KEY：联网检索不可用，本地题库/资料功能照常可用'
      : (config.enabled !== true
        ? '联网检索已停用：本地功能照常可用'
        : (remaining <= 0 ? ('今日联网预算已用完（' + config.dailyBudget + ' 次）：本地功能照常可用') : ('联网可用，今日剩余 ' + remaining + ' 次')))
  }
}

async function bumpUsage () {
  let usage = { date: today(), calls: 0 }
  try { usage = await readJson(usagePath(), usage) } catch { /* ignore */ }
  if (!usage || usage.date !== today()) usage = { date: today(), calls: 0 }
  usage.calls = Number(usage.calls || 0) + 1
  await fs.mkdir(studyHome(), { recursive: true })
  await writeJson(usagePath(), usage)
  return usage
}

async function acquire () {
  const run = chain.then(async () => {
    const wait = Math.max(0, lastCallAt + DEFAULTS.minIntervalMs - Date.now())
    if (wait > 0) await sleep(wait)
    lastCallAt = Date.now()
  })
  chain = run.catch(() => {})
  return run
}

async function tavilyRequest (endpoint, body) {
  const config = await loadConfig()
  if (!config.apiKey) throw new ResearchError('no-key', '未配置 TAVILY_API_KEY，联网检索不可用', 503)
  if (config.enabled !== true) throw new ResearchError('disabled', '联网检索已停用（设置里可重新开启）', 503)
  const status = await researchStatus()
  if (status.remaining <= 0) throw new ResearchError('budget-exceeded', '今日联网预算已用完，已降级为本地题库模式', 429)
  await acquire()
  const requestId = crypto.randomUUID().slice(0, 8)
  let lastError = null
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20000)
    const startedAt = Date.now()
    try {
      const response = await fetch('https://api.tavily.com/' + endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-request-id': requestId },
        body: JSON.stringify({ api_key: config.apiKey, ...body }),
        signal: controller.signal,
      })
      const data = await response.json().catch(() => null)
      const tookMs = Date.now() - startedAt
      if (response.ok) {
        await bumpUsage()
        return { data, meta: { requestId, status: response.status, tookMs, attempt } }
      }
      const message = data && (data.detail || data.error || data.message) ? String(data.detail || data.error || data.message) : ('HTTP ' + response.status)
      lastError = new ResearchError(response.status === 401 || response.status === 403 ? 'unauthorized' : 'upstream', 'Tavily 请求失败：' + message.slice(0, 200), 502)
      if (!RETRYABLE.has(response.status)) throw lastError
    } catch (error) {
      if (error instanceof ResearchError) throw error
      lastError = new ResearchError('network', '联网检索失败：' + String(error && error.message ? error.message : error).slice(0, 200), 503)
    } finally {
      clearTimeout(timer)
    }
    if (attempt < 3) await sleep(400 * Math.pow(2, attempt - 1))
  }
  throw lastError || new ResearchError('network', '联网检索失败', 503)
}

function cleanText (value, limit = 2000) {
  return String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, limit)
}

export async function searchWeb ({ query, maxResults = 6, includeDomains, searchDepth } = {}) {
  const q = cleanText(query, 300)
  if (q === '') throw new ResearchError('empty-query', '请填写检索关键词', 400)
  const payload = {
    query: q,
    max_results: Math.max(1, Math.min(Number(maxResults) || 6, 10)),
    search_depth: searchDepth === 'advanced' ? 'advanced' : 'basic',
    include_answer: false,
    include_raw_content: false,
  }
  if (Array.isArray(includeDomains) && includeDomains.length > 0) payload.include_domains = includeDomains.map(String).slice(0, 8)
  const { data, meta } = await tavilyRequest('search', payload)
  const results = Array.isArray(data && data.results) ? data.results : []
  return {
    ok: true,
    query: q,
    requestId: meta.requestId,
    tookMs: meta.tookMs,
    results: results.slice(0, payload.max_results).map(item => ({
      title: cleanText(item.title, 300),
      url: cleanText(item.url, 1000),
      snippet: cleanText(item.content, 1200),
      score: Number(item.score) || 0,
      publishedAt: cleanText(item.published_date, 40) || null,
    })),
    line: '检索到 ' + results.length + ' 条候选（仅标题/摘要，未抓正文）',
  }
}

export async function extractPages ({ urls } = {}) {
  const list = Array.isArray(urls) ? [...new Set(urls.map(String).filter(u => /^https?:\/\//i.test(u)))].slice(0, 5) : []
  if (list.length === 0) throw new ResearchError('no-urls', '请选择要抓取正文的结果（最多 5 条）', 400)
  const { data, meta } = await tavilyRequest('extract', { urls: list, extract_depth: 'basic', include_images: false })
  const rows = Array.isArray(data && data.results) ? data.results : []
  return {
    ok: true,
    requestId: meta.requestId,
    tookMs: meta.tookMs,
    results: rows.slice(0, list.length).map(item => ({
      url: cleanText(item.url, 1000),
      title: cleanText(item.title, 300),
      content: String(item.raw_content || item.content || '').slice(0, 60000),
      publishedAt: cleanText(item.published_date, 40) || null,
    })).filter(item => item.url !== ''),
    failed: Array.isArray(data && data.failed_results) ? data.failed_results.slice(0, 5).map(x => cleanText(x && (x.url || x.error), 200)) : [],
  }
}

export async function saveResearchConfig ({ apiKey, enabled, dailyBudget } = {}) {
  const current = await loadConfig()
  const next = {
    apiKey: typeof apiKey === 'string' && apiKey.trim() !== '' ? apiKey.trim() : current.apiKey,
    enabled: enabled === undefined ? current.enabled : enabled === true,
    dailyBudget: Math.max(1, Math.min(Number(dailyBudget) || current.dailyBudget, 10000)),
  }
  if (!next.apiKey) throw new ResearchError('missing-key', '未提供 API Key', 400)
  await fs.mkdir(studyHome(), { recursive: true })
  await writeJson(configPath(), next)
  try { await fs.chmod(configPath(), 0o600) } catch { /* Windows 忽略 */ }
  return researchStatus()
}

export function toPublicError (error) {
  if (error instanceof ResearchError) return { status: error.status, code: error.code, message: error.message }
  return { status: 502, code: 'research-failed', message: '联网检索失败：' + String(error && error.message ? error.message : error) }
}