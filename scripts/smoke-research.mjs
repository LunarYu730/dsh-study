import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
const home = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-research-smoke-'))
process.env.DSH_HOME = home
await fs.mkdir(path.join(home, 'dsh-study'), { recursive: true })
await fs.writeFile(path.join(home, 'dsh-study', 'research.json'), JSON.stringify({ apiKey: 'test-key-not-real', enabled: true, dailyBudget: 2 }), 'utf8')
const calls = []
globalThis.fetch = async (url, options) => {
  calls.push({ url, body: JSON.parse(options.body) })
  if (String(url).endsWith('/search')) return { ok: true, status: 200, json: async () => ({ results: [{ title: 'T', url: 'https://example.com/a', content: '摘要', score: 0.9, published_date: '2026-01-01' }] }) }
  if (String(url).endsWith('/extract')) return { ok: true, status: 200, json: async () => ({ results: [{ url: 'https://example.com/a', title: 'T', raw_content: '正文内容' }] }) }
  return { ok: true, status: 200, json: async () => ({}) }
}
const { researchStatus, searchWeb, extractPages } = await import(new URL('../lib/research.js', import.meta.url).href)
const status = await researchStatus()
if (!status.configured || status.dailyBudget !== 2) throw new Error('status 配置未生效')
const search = await searchWeb({ query: '测试查询', maxResults: 2 })
if (search.results.length !== 1 || search.results[0].url !== 'https://example.com/a') throw new Error('search 映射失败')
const extract = await extractPages({ urls: ['https://example.com/a'] })
if (extract.results[0].content !== '正文内容') throw new Error('extract 映射失败')
let budgetError = null
try { await searchWeb({ query: '第三次' }) } catch (error) { budgetError = error.code }
if (budgetError !== 'budget-exceeded') throw new Error('预算限制未生效：' + budgetError)
const serialized = JSON.stringify({ status, search, extract })
if (serialized.includes('test-key-not-real')) throw new Error('密钥出现在返回值中')
console.log('ok research smoke', JSON.stringify({ calls: calls.length, budgetError }))