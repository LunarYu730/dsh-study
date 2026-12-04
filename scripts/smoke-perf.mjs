/**
 * smoke：性能/分页裁剪（ROI-6+）
 * 用法：node scripts/smoke-perf.mjs <libraryRoot>
 * 覆盖：
 *  - writeJson gzip：JSON > 2KB 且 Accept-Encoding 含 gzip 时 content-encoding=gzip + vary，解压后 JSON 与未压缩一致；
 *    未协商 gzip / 小于 2KB / 错误响应不压缩；
 *  - GET /papers?summary=1 不带 sections，GET /papers?id= 带 sections，不存在 404；
 *  - GET /questions?compact=1 剔除 passage/evidence/math/tech/code 且用 hasPassage 代替；
 *  - GET /questions?fields=list 只回列表字段白名单（无 answer/analysis/passage/evidence/math/tech/code/options），GET /questions?id= 返回完整字段，不存在 404；
 *  - 普通请求（不带裁剪参数）行为不变。
 */
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { createStudyService } from '../lib/service.js'
import { createApiHandler } from '../lib/http.js'

// 安全阀（T12）：没显式给 DSH_HOME，或 DSH_HOME 指向真实 ~/.dsh 时，一律改用临时目录，
// 避免测试数据写进真实档案（此前 ROI-6 性能题就是这样污染过真实题库）。
const realDshHome = path.join(os.homedir(), '.dsh')
const dshHome = process.env.DSH_HOME && process.env.DSH_HOME.trim() !== '' ? path.resolve(process.env.DSH_HOME) : ''
if (dshHome === '' || dshHome === path.resolve(realDshHome)) {
  process.env.DSH_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-study-perf-home-'))
}

const libraryRoot = process.argv[2]
if (!libraryRoot) throw new Error('用法：node scripts/smoke-perf.mjs <临时 libraryRoot>')
if (path.resolve(libraryRoot).startsWith(path.join(os.homedir(), '.dsh', 'dsh-study'))) {
  throw new Error('拒绝在真实学习库上跑性能 smoke：' + libraryRoot)
}
if (!libraryRoot) throw new Error('缺少 libraryRoot 参数：node scripts/smoke-perf.mjs <libraryRoot>')
const quiet = { info () {}, warn () {} }
const service = createStudyService({ logger: quiet, config: { libraryRoot } })
const assert = (condition, message) => { if (!condition) throw new Error(message) }

// 1) 造数据：一张带 sections 的卷 + 40 道带 passage/evidence/math/tech/code 的题（让 /questions 原始 JSON 超过 2KB）
const savedPaper = await service.savePaper({
  subject: 'cs',
  kind: 'chapter',
  title: 'ROI-6 摘要/按需卷',
  durationMin: 30,
  fullScore: 100,
  sections: [{ name: '一、选择', items: [{ no: 1 }, { no: 2 }] }],
})
const paperId = savedPaper.item.id
assert(paperId, 'savePaper 未返回 id')

const items = []
for (let index = 0; index < 40; index += 1) {
  items.push({
    subject: 'cs',
    point: '性能裁剪',
    kind: 'choice',
    stem: 'ROI-6 性能题 ' + (index + 1) + '：判断下列说法是否正确。' + '这是一段用来撑大响应体的题干文本。'.repeat(6),
    options: ['A. 选项一', 'B. 选项二', 'C. 选项三', 'D. 选项四'],
    answer: 'A',
    analysis: '解析：' + '性能优化要按 ROI 排序。'.repeat(20),
    passage: '阅读材料：' + '文章正文用于测试列表精简。'.repeat(80),
    evidence: { paragraph: 1, quote: '阅读材料' },
    math: { answerExpr: '2x-1', samples: [{ x: 1, expected: 1 }, { x: 2, expected: 3 }] },
    tech: { product: 'Windows', version: '10', basis: '《大学计算机基础》第 3 章', asOf: '2026-09-01' },
    code: { standard: 'C99', compiler: 'GCC 13.2', platform: 'Linux x86-64', inputs: [{ stdin: '3', expected: '6' }] },
  })
}
const addedQuestions = await service.addQuestions({ subject: 'cs', items })
assert(addedQuestions.added === 40, '/questions 造数据应为 40 题，实际 ' + addedQuestions.added)

// 2) 起本地 HTTP 服务（临时库，不碰真实宿主）
const server = http.createServer(createApiHandler({ service, logger: quiet }))
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port
const base = 'http://127.0.0.1:' + port

function request (pathname, headers = {}) {
  return new Promise((resolve, reject) => {
    const request = http.request(base + pathname, {
      method: 'GET',
      headers: { accept: 'application/json', ...headers },
    }, response => {
      const chunks = []
      response.on('data', chunk => chunks.push(chunk))
      response.on('end', () => {
        const raw = Buffer.concat(chunks)
        let text = ''
        let decodeError = null
        try {
          text = response.headers['content-encoding'] === 'gzip' ? gunzipSync(raw).toString('utf8') : raw.toString('utf8')
        } catch (error) {
          decodeError = error
        }
        let body = null
        if (decodeError === null) {
          try { body = JSON.parse(text) } catch { body = null }
        }
        resolve({ status: response.statusCode, headers: response.headers, raw, body, decodeError })
      })
    })
    request.on('error', reject)
    request.end()
  })
}

try {
  // 3) 试卷：普通请求保持旧行为（含 sections）
  const plainPapers = await request('/dsh-study/api/papers')
  assert(plainPapers.status === 200, 'GET /papers 状态应为 200，实际 ' + plainPapers.status)
  assert(plainPapers.headers['content-encoding'] === undefined, '未协商 gzip 时不应压缩')
  const fullPaper = plainPapers.body.items[0]
  assert(fullPaper && fullPaper.id === paperId, '普通 /papers 应返回刚存的卷')
  assert(Array.isArray(fullPaper.sections) && fullPaper.sections.length > 0, '普通 /papers 应保留 sections')

  // 4) 摘要列表：sections 不下发，列表字段仍在
  const summaryPapers = await request('/dsh-study/api/papers?summary=1')
  assert(summaryPapers.status === 200, 'GET /papers?summary=1 状态应为 200')
  const summaryPaper = summaryPapers.body.items[0]
  assert(summaryPaper && summaryPaper.id === paperId, '摘要列表应返回同一张卷')
  assert(summaryPaper.sections === undefined, '摘要列表不应带 sections（实际有）')
  assert(summaryPaper.hasSections === true, '摘要列表应给 hasSections=true')
  assert(summaryPaper.itemCount === fullPaper.itemCount, '摘要列表 itemCount 应与完整卷一致')
  assert(summaryPaper.fullScore === fullPaper.fullScore, '摘要列表 fullScore 应与完整卷一致')
  assert(summaryPaper.durationMin === 30, '摘要列表 durationMin 应保留')
  assert(summaryPaper.title === fullPaper.title, '摘要列表 title 应保留')
  assert(summaryPaper.kind === 'chapter' && summaryPaper.status === 'todo', '摘要列表 kind/status 应保留')
  assert(summaryPapers.body.total === 1, '摘要列表 total 应保留')

  // 5) 按 id 取完整卷 / 404
  const paperById = await request('/dsh-study/api/papers?id=' + encodeURIComponent(paperId))
  assert(paperById.status === 200, 'GET /papers?id= 状态应为 200')
  assert(Array.isArray(paperById.body.item.sections) && paperById.body.item.sections.length > 0, 'GET /papers?id= 应返回 sections')
  const missingPaper = await request('/dsh-study/api/papers?id=p_missing', { 'accept-encoding': 'gzip' })
  assert(missingPaper.status === 404, '不存在的试卷应 404，实际 ' + missingPaper.status)
  assert(missingPaper.body && missingPaper.body.ok === false, '404 应返回 ok:false JSON')
  assert(missingPaper.headers['content-encoding'] === undefined, '错误响应不应压缩')

  // 6) 题库精简：passage/evidence/math/tech/code 不下发，hasPassage 代替，quality 保留
  const compact = await request('/dsh-study/api/questions?limit=200&compact=1')
  assert(compact.status === 200, 'GET /questions?compact=1 状态应为 200')
  assert(compact.body.items.length === 40, '精简列表应返回 40 题，实际 ' + compact.body.items.length)
  const compactItem = compact.body.items[0]
  assert(compactItem.passage === undefined, 'compact 不应带 passage')
  assert(compactItem.evidence === undefined, 'compact 不应带 evidence')
  assert(compactItem.math === undefined, 'compact 不应带 math')
  assert(compactItem.tech === undefined, 'compact 不应带 tech')
  assert(compactItem.code === undefined, 'compact 不应带 code')
  assert(compactItem.hasPassage === true, 'compact 应给 hasPassage=true')
  assert(typeof compactItem.stem === 'string' && compactItem.stem !== '', 'compact 应保留 stem')
  assert(compactItem.quality && typeof compactItem.quality === 'object', 'compact 应保留 quality 摘要')
  assert(compactItem.lifecycle && compactItem.sourceVerify, 'compact 应保留 lifecycle/sourceVerify')

  // 6b) 列表字段白名单：只保留列表页需要字段，答案/解析/正文/证据/校验原始 JSON 都不下发
  const listOnly = await request('/dsh-study/api/questions?limit=200&fields=list')
  assert(listOnly.status === 200, 'GET /questions?fields=list 状态应为 200')
  assert(listOnly.body.items.length === 40, '字段白名单列表应返回 40 题，实际 ' + listOnly.body.items.length)
  const listItem = listOnly.body.items[0]
  for (const key of ['answer', 'analysis', 'passage', 'evidence', 'math', 'tech', 'code', 'options', 'blank', 'rubric']) {
    assert(listItem[key] === undefined, 'fields=list 不应带 ' + key)
  }
  const listAllowed = new Set(['id', 'subject', 'point', 'kind', 'chapter', 'stem', 'version', 'lifecycle', 'audit', 'sourceType', 'sourceVerify', 'validation', 'quality', 'hasPassage', 'points', 'updatedAt'])
  for (const key of Object.keys(listItem)) {
    assert(listAllowed.has(key), 'fields=list 多带了字段：' + key)
  }
  assert(listItem.id === compactItem.id && typeof listItem.stem === 'string' && listItem.stem !== '', 'fields=list 应保留 id/stem')
  assert(listItem.subject === 'cs' && listItem.point === '性能裁剪' && listItem.kind === 'choice', 'fields=list 应保留 subject/point/kind')
  assert(listItem.hasPassage === true, 'fields=list 应给 hasPassage=true')
  assert(listItem.quality && typeof listItem.quality === 'object', 'fields=list 应保留 quality 摘要')
  assert(listItem.lifecycle && listItem.sourceVerify, 'fields=list 应保留 lifecycle/sourceVerify')
  assert(listOnly.raw.length < compact.raw.length, '字段白名单应比 compact 更小（' + listOnly.raw.length + ' vs ' + compact.raw.length + '）')

  // 7) 按 id 取完整题 / 404
  const fullQuestion = await request('/dsh-study/api/questions?id=' + encodeURIComponent(compactItem.id))
  assert(fullQuestion.status === 200, 'GET /questions?id= 状态应为 200')
  const fullItem = fullQuestion.body.item
  assert(typeof fullItem.passage === 'string' && fullItem.passage.length > 0, 'GET /questions?id= 应返回 passage 原文')
  assert(fullItem.evidence && fullItem.evidence.quote === '阅读材料', 'GET /questions?id= 应返回 evidence')
  assert(fullItem.math && fullItem.math.answerExpr === '2x-1', 'GET /questions?id= 应返回 math')
  assert(fullItem.tech && fullItem.tech.product === 'Windows', 'GET /questions?id= 应返回 tech')
  assert(fullItem.code && fullItem.code.standard === 'C99', 'GET /questions?id= 应返回 code')
  assert(fullItem.quality && typeof fullItem.quality === 'object', 'GET /questions?id= 应带 quality')
  const missingQuestion = await request('/dsh-study/api/questions?id=q_missing')
  assert(missingQuestion.status === 404, '不存在的题目应 404，实际 ' + missingQuestion.status)

  // 8) gzip：>2KB 响应协商后压缩，解压后 JSON 与未压缩逐字节等价
  const bigPlain = await request('/dsh-study/api/questions?limit=200', { 'accept-encoding': 'identity' })
  const bigGzip = await request('/dsh-study/api/questions?limit=200', { 'accept-encoding': 'gzip, deflate' })
  assert(bigPlain.status === 200 && bigGzip.status === 200, '大响应请求应 200')
  assert(bigPlain.headers['content-encoding'] === undefined, 'identity 请求不应压缩')
  const plainBytes = bigPlain.raw.length
  assert(plainBytes > 2048, '造数据应让 /questions 原始响应超过 2KB，实际 ' + plainBytes)
  assert(bigGzip.headers['content-encoding'] === 'gzip', '协商 gzip 时应设置 content-encoding: gzip，实际 ' + bigGzip.headers['content-encoding'])
  assert(String(bigGzip.headers.vary || '').toLowerCase().indexOf('accept-encoding') >= 0, 'gzip 响应应设置 vary: Accept-Encoding')
  assert(Number(bigGzip.headers['content-length']) === bigGzip.raw.length, 'content-length 应为压缩后长度')
  assert(bigGzip.decodeError === null, 'gzip 响应应能解压：' + (bigGzip.decodeError && bigGzip.decodeError.message))
  assert(bigGzip.body !== null, 'gzip 解压后应是合法 JSON')
  assert(JSON.stringify(bigGzip.body) === JSON.stringify(bigPlain.body), 'gzip 解压后 JSON 应与未压缩响应一致')
  assert(bigGzip.raw.length < plainBytes, 'gzip 传输字节应小于原始字节（' + bigGzip.raw.length + ' vs ' + plainBytes + '）')

  // 9) 阈值/协商：<2KB 不压缩；gzip;q=0 视为不接受 gzip
  const smallGzip = await request('/dsh-study/api/papers?summary=1', { 'accept-encoding': 'gzip' })
  assert(smallGzip.headers['content-encoding'] === undefined, '小于 2KB 的 JSON 不应压缩')
  const qZero = await request('/dsh-study/api/questions?limit=200', { 'accept-encoding': 'gzip;q=0' })
  assert(qZero.headers['content-encoding'] === undefined, 'gzip;q=0 不应压缩')

  console.log(JSON.stringify({
    ok: true,
    paperId,
    checks: [
      'gzip >2KB 压缩且解压一致',
      '小响应/错误响应/q=0 不压缩',
      '/papers?summary=1 无 sections 且列表字段保留',
      '/papers?id= 返回 sections，404 正常',
      '/questions?compact=1 剔除 passage/evidence/math/tech/code 且 hasPassage',
      '/questions?fields=list 只回列表字段白名单（无 answer/analysis/passage/evidence/math/tech/code/options）',
      '/questions?id= 返回完整字段，404 正常',
    ],
    bytes: { questionsFull: plainBytes, questionsGzip: bigGzip.raw.length, questionsCompact: compact.raw.length, questionsList: listOnly.raw.length, papersSummary: summaryPapers.raw.length },
  }, null, 2))
} finally {
  await new Promise(resolve => server.close(resolve))
}
