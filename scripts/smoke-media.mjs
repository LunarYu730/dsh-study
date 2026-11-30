import { createStudyService } from '../lib/service.js'
import fs from 'node:fs'

const [libraryRoot, pageImage] = process.argv.slice(2)
const quiet = { info() {}, warn() {} }
const service = createStudyService({ logger: quiet, config: { libraryRoot } })
const imported = await service.importImages({ subject: 'cs', images: [{ path: pageImage }] })
const id = imported.items[0].id

// 1x1 白色 JPEG
const TINY_JPEG = '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwcJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPDs0NDP/wAALCAABAAEBAREA/8QAFAABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/ALgA/9k='

const l2 = await service.saveMediaVariant({ id, kind: 'l2', dataUrl: 'data:image/jpeg;base64,' + TINY_JPEG })
const thumb = await service.saveMediaVariant({ id, kind: 'thumb', dataUrl: 'data:image/jpeg;base64,' + TINY_JPEG })
const rows = await service.listMistakes({ limit: 5 })
const row = rows.items.find(item => item.id === id)

let badData = ''
try {
  await service.saveMediaVariant({ id, kind: 'l2', dataUrl: 'not-a-data-url' })
} catch (error) {
  badData = error.code || 'error'
}

console.log(JSON.stringify({
  l2: { file: l2.file, bytes: l2.bytes, exists: fs.existsSync(l2.file) ? true : fs.existsSync(libraryRoot + '/' + l2.file) },
  thumb: { file: thumb.file, bytes: thumb.bytes },
  record: { l2: row.l2 || null, thumb: row.thumb || null, l2Bytes: row.l2Bytes || null },
  badDataRejected: badData,
}, null, 2))
