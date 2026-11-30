/**
 * 离线冒烟测试：不经过 DSH 宿主，直接跑 host 半的 归档 → 去重 → 批改回填 → 统计。
 * 用法：node scripts/smoke.mjs <libraryRoot> <image1> [image2...]
 */
import { createStudyService } from '../lib/service.js'

const [libraryRoot, ...imagePaths] = process.argv.slice(2)
if (!libraryRoot || imagePaths.length === 0) {
  console.error('usage: node scripts/smoke.mjs <libraryRoot> <image...>')
  process.exit(2)
}

const quiet = { info: () => {}, warn: () => {} }
const service = createStudyService({ logger: quiet, config: { libraryRoot } })
const health = await service.health('smoke.local')

const imported = await service.importImages({
  subject: 'cs',
  images: imagePaths.map(p => ({ path: p })),
  point: '数制转换',
})
const reimported = await service.importImages({
  subject: 'cs',
  images: imagePaths.map(p => ({ path: p })),
})

const first = imported.items.find(item => item.ok && !item.duplicate)
const grading = first
  ? await service.updateMistake({
    id: first.id,
    stem: '计算机存储信息的最小单位是______，基本单位是______。',
    studentAnswer: 'B , KB',
    myAnswer: 'B , KB',
    rightAnswer: '位（bit）、字节（Byte）',
    analysis: '最小单位是位，基本单位是字节。',
    verdict: 'marked-wrong',
    gradedBy: 'mark',
    errorReason: 'concept',
    confidence: 0.93,
    type: 'concept',
  })
  : null

// 一条空白题：不会，需要入库并配解析
const blank = first
  ? await service.updateMistake({
    id: (imported.items[1] ?? first).id,
    stem: '（空白）计算机中正数的数符位为____。',
    verdict: 'blank-unknown',
    gradedBy: 'user',
    subtype: 'unknown',
    confidence: 0.9,
  })
  : null

const summary = await service.gradingSummary({})
const list = await service.listMistakes({ limit: 20 })
const media = list.items[0] ? await service.mediaFile(list.items[0].file) : null

console.log(JSON.stringify({
  health: { version: health.version, build: health.build, profileId: health.profileId, libraryExists: health.libraryExists },
  import: { wrote: imported.wrote, duplicates: imported.duplicates, failed: imported.failed, items: imported.items.map(i => ({ ok: i.ok, dup: i.duplicate, id: i.id, file: i.file })) },
  reimport: { wrote: reimported.wrote, duplicates: reimported.duplicates },
  grading: grading ? { id: grading.item.id, verdict: grading.item.verdict, gradedBy: grading.item.gradedBy, status: grading.item.status, studentAnswer: grading.item.studentAnswer } : null,
  blank: blank ? { id: blank.item.id, verdict: blank.item.verdict, subtype: blank.item.subtype, status: blank.item.status } : null,
  summary: { total: summary.total, wrong: summary.wrong, blank: summary.blank, line: summary.line, byVerdict: summary.byVerdict },
  media: media ? media.contentType : null,
}, null, 2))
