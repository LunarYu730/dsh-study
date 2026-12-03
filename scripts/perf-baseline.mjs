/**
 * 性能基线：对运行中的宿主逐接口采样（默认 20 次），输出 avg/p50/p95 与响应字节数。
 * 用法：DSH_WEB_URL=http://127.0.0.1:59757 node scripts/perf-baseline.mjs [次数]
 * 只读，不写任何文件；结果直接打印 JSON，便于贴进验收文档。
 */
const base = (process.env.DSH_WEB_URL || 'http://127.0.0.1:59757').replace(/\/$/, '')
const rounds = Math.max(3, Math.min(Number(process.argv[2]) || 20, 100))
const endpoints = [
  ['/health', '/dsh-study/api/health'],
  ['/today', '/dsh-study/api/today'],
  ['/inbox', '/dsh-study/api/inbox'],
  ['/mistakes', '/dsh-study/api/mistakes?limit=100&hideSplit=1'],
  ['/questions', '/dsh-study/api/questions?limit=200'],
  ['/papers', '/dsh-study/api/papers'],
  ['/practice', '/dsh-study/api/practice?limit=10'],
  ['/practice/settings', '/dsh-study/api/practice/settings'],
  ['/mocks', '/dsh-study/api/mocks?limit=20'],
]
const result = {}
for (const [name, path] of endpoints) {
  const times = []
  let bytes = 0
  let status = 0
  for (let i = 0; i < rounds; i += 1) {
    const start = performance.now()
    try {
      const response = await fetch(base + path)
      const text = await response.text()
      bytes = text.length
      status = response.status
    } catch {
      status = -1
    }
    times.push(performance.now() - start)
  }
  times.sort((left, right) => left - right)
  const avg = times.reduce((sum, value) => sum + value, 0) / times.length
  result[name] = {
    status,
    bytes,
    avg: Number(avg.toFixed(2)),
    p50: Number(times[Math.floor(rounds * 0.5)].toFixed(2)),
    p95: Number(times[Math.floor(rounds * 0.95)].toFixed(2)),
    min: Number(times[0].toFixed(2)),
    max: Number(times[rounds - 1].toFixed(2)),
  }
}
console.log(JSON.stringify({ base, rounds, measuredAt: new Date().toISOString(), endpoints: result }, null, 1))
