import { createStudyService } from '../lib/service.js'

const [libraryRoot, image] = process.argv.slice(2)
const service = createStudyService({ logger: { info() {}, warn() {} }, config: { libraryRoot } })
const imp = await service.importImages({ subject: 'cs', images: [{ path: image }] })
const id = imp.items[0].id

const r1 = await service.updateMistake({ id, rotation: 90 })
const r2 = await service.updateMistake({ id, rotation: -90 })
const r3 = await service.updateMistake({ id, rotation: 450 })
const r4 = await service.updateMistake({ id, crop: { x: 0.1, y: 0.2, w: 0.5, h: 0.5 } })
const r5 = await service.updateMistake({ id, crop: null })
const r6 = await service.updateMistake({ id, stem: '改过的题干', studentAnswer: '新答案', rightAnswer: '正解', analysis: '解析', verdict: 'ai-wrong', status: 'done' })

console.log(JSON.stringify({
  id,
  rot90: r1.item.rotation,
  rotNegative: r2.item.rotation,
  rot450: r3.item.rotation,
  crop: r4.item.crop,
  cropCleared: r5.item.crop,
  edited: { stem: r6.item.stem, studentAnswer: r6.item.studentAnswer, verdict: r6.item.verdict, status: r6.item.status },
}, null, 2))
