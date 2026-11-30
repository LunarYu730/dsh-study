import { createStudyService } from '../lib/service.js'

const service = createStudyService({ logger: { info() {}, warn() {} } })
const queries = process.argv.slice(2)
const out = []
for (const q of queries) {
  const result = await service.searchMistakes({ q, limit: 10 })
  out.push({ q, hits: result.items.map(item => ({ id: item.id, sim: item.similarity, stem: String(item.stem || '').slice(0, 24) })) })
}
console.log(JSON.stringify(out, null, 2))
