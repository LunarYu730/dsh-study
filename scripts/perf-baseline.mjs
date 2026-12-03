/**
 * 性能基线：对运行中的宿主逐接口采样（默认 20 次），输出 avg/p50/p95 与响应字节数。
 * 用法：DSH_WEB_URL=http://127.0.0.1:59757 node scripts/perf-baseline.mjs [次数]
 * 只读，不写任何文件；结果直接打印 JSON，便于贴进验收文档。
 *
 * ROI-6：每个接口给两列字节数——
 *   bytes     ：未压缩（Accept-Encoding: identity）时的响应字节；
 *   gzipBytes ：客户端协商 gzip（Accept-Encoding: gzip）时实际传输的压缩字节。
 * 用 node:http 手动发请求，避免 fetch 自动解压后拿不到传输字节；gzip 响应会先解压校验 JSON。
 */
import http from 'node:http'
import { gunzipSync } from 'node:zlib'

const base = (process.env.DSH_WEB_URL || 'http://127.0.0.1:59757').replace(/\/$/, '')
const rounds = Math.max(3, Math.min(Number(process.argv[2]) || 20, 100))
const endpoints = [
  ['/health', '/dsh-study/api/health'],
  ['/today', '/dsh-study/api/today'],
  ['/inbox', '/dsh-study/api/inbox'],
  ['/mistakes', '/dsh-study/api/mistakes?limit=100&hideSplit=1'],
  ['/questions', '/dsh-study/api/questions?limit=200'],
  ['/questions?compact=1', '/dsh-study/api/questions?limit=200&compact=1'],
  ['/papers', '/dsh-study/api/papers'],
  ['/papers?summary=1', '/dsh-study/api/papers?summary=1'],
  ['/practice', '/dsh-study/api/practice?limit=10'],
  ['/practice/settings', '/dsh-study/api/practice/settings'],
  ['/mocks', '/dsh-study/api/mocks?limit=20'],
]

function requestOnce (url, acceptEncoding) {
  return new Promise(resolve => {
    const started = performance.now()
    const request = http.request(url, {
      method: 'GET',
      headers: { accept: 'application/json', 'accept-encoding': acceptEncoding },
    }, response => {
      const chunks = []
      response.on('data', chunk => chunks.push(chunk))
      response.on('end', () => {
        const raw = Buffer.concat(chunks)
        let jsonOk = false
        try {
          const text = response.headers['content-encoding'] === 'gzip' ? gunzipSync(raw).toString('utf8') : raw.toString('utf8')
          JSON.parse(text)
          jsonOk = true
        } catch {
          jsonOk = false
        }
        resolve({
          ms: performance.now() - started,
          bytes: raw.length,
          status: response.statusCode,
          encoding: response.headers['content-encoding'] || '',
          jsonOk,
        })
      })
    })
    request.setTimeout(10000, () => request.destroy(new Error('timeout')))
    request.on('error', () => resolve({ ms: performance.now() - started, bytes: 0, status: -1, encoding: '', jsonOk: false }))
    request.end()
  })
}

const result = {}
for (const [name, path] of endpoints) {
  const url = base + path
  const identity = await requestOnce(url, 'identity')
  const times = []
  let gzipBytes = 0
  let status = identity.status
  let encoding = ''
  let jsonOk = identity.jsonOk
  for (let i = 0; i < rounds; i += 1) {
    const sampled = await requestOnce(url, 'gzip')
    times.push(sampled.ms)
    gzipBytes = sampled.bytes
    status = sampled.status
    encoding = sampled.encoding
    jsonOk = sampled.jsonOk
  }
  times.sort((left, right) => left - right)
  const avg = times.reduce((sum, value) => sum + value, 0) / times.length
  result[name] = {
    status,
    bytes: identity.bytes,
    gzipBytes,
    gzipRatio: identity.bytes > 0 ? Number((gzipBytes / identity.bytes).toFixed(3)) : null,
    contentEncoding: encoding,
    jsonOk,
    avg: Number(avg.toFixed(2)),
    p50: Number(times[Math.floor(rounds * 0.5)].toFixed(2)),
    p95: Number(times[Math.floor(rounds * 0.95)].toFixed(2)),
    min: Number(times[0].toFixed(2)),
    max: Number(times[rounds - 1].toFixed(2)),
  }
}
console.log(JSON.stringify({ base, rounds, measuredAt: new Date().toISOString(), endpoints: result }, null, 1))
