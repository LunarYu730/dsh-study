/**
 * 裁题区 / 搜索 / 复习 冒烟测试（离线，不经过宿主）。
 * 用法：node scripts/smoke-split.mjs <libraryRoot> <pageImage>
 */
import { createStudyService } from '../lib/service.js'

const [libraryRoot, pageImage] = process.argv.slice(2)
if (!libraryRoot || !pageImage) {
  console.error('usage: node scripts/smoke-split.mjs <libraryRoot> <pageImage>')
  process.exit(2)
}

const quiet = { info: () => {}, warn: () => {} }
const service = createStudyService({ logger: quiet, config: { libraryRoot } })

const imported = await service.importImages({ subject: 'cs', images: [{ path: pageImage }] })
const pageFile = imported.items[0].file
const pageRow = await service.listMistakes({ limit: 5 })
const pageId = pageRow.items[0].id

const split = await service.splitMistakes({
  file: pageFile,
  subject: 'cs',
  items: [
    {
      crop: { x: 0.08, y: 0.30, w: 0.86, h: 0.08 },
      stem: '18. 计算机中，正数的数符位为______，其原码、反码、补码______（相同/不同）。',
      studentAnswer: '1；相同', rightAnswer: '0；相同',
      analysis: '正数符号位为 0，三码相同。',
      verdict: 'marked-wrong', gradedBy: 'mark', errorReason: 'concept', point: '原码/反码/补码',
      confidence: 0.92,
    },
    {
      crop: { x: 0.08, y: 0.46, w: 0.86, h: 0.10 },
      stem: '17. 计算机存储信息的最小单位是______，基本单位是______。',
      studentAnswer: 'B；KB', rightAnswer: '位（bit）；字节（Byte）',
      analysis: '最小单位是位，基本单位是字节。',
      verdict: 'blank-unknown', gradedBy: 'user', subtype: 'unknown', point: '存储单位',
      confidence: 0.9,
    },
    {
      crop: { x: 0.9, y: 0.9, w: 0.5, h: 0.5 },
      stem: '越界裁框测试（应被夹回页面内）',
      verdict: 'uncertain', gradedBy: 'ai',
    },
  ],
})

const hidden = await service.listMistakes({ limit: 50, hideSplit: true })
const withSplit = await service.listMistakes({ limit: 50 })
const search = await service.searchMistakes({ q: '正数的数符位', limit: 3 })
const pointSearch = await service.searchMistakes({ point: '存储单位', limit: 3 })
const reviewed = await service.reviewMistake({ id: split.ids[0], note: 'smoke' })
const health = await service.health()

console.log(JSON.stringify({
  pageFile,
  pageId,
  pageSize: split.pageSize,
  created: split.created,
  crops: split.items.map(item => ({ id: item.id, crop: item.crop, stem: item.stem.slice(0, 12), verdict: item.verdict })),
  clamp: split.items[2] ? split.items[2].crop : null,
  listHideSplit: hidden.items.length,
  listAll: withSplit.items.length,
  searchHit: search.items.map(item => ({ id: item.id, similarity: item.similarity, point: item.point })),
  pointHit: pointSearch.items.map(item => ({ id: item.id, point: item.point })),
  reviewed: { stage: reviewed.stage, nextAt: reviewed.nextAt, history: reviewed.item.review.history.length },
  health: { total: health.mistakes.total, dueReview: health.mistakes.dueReview, byStatus: health.mistakes.byStatus },
}, null, 2))
