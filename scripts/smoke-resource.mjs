import { createStudyService } from '../lib/service.js'
import fs from 'node:fs'
import path from 'node:path'

const [libraryRoot, sourceFile] = process.argv.slice(2)
const service = createStudyService({ logger: { info() {}, warn() {} }, config: { libraryRoot } })
const first = await service.addResource({ title: '测试资料', sourcePath: sourceFile, summary: '摘要', tags: ['教材'] })
const second = await service.addResource({ title: '同名再导入', sourcePath: sourceFile })
const list = await service.listResources({})
const copiedAbs = path.join(libraryRoot, first.item.file)
const secondAbs = path.join(libraryRoot, second.item.file)
console.log(JSON.stringify({
  first: { file: first.item.file, copiedBytes: first.copied ? first.copied.bytes : null, exists: fs.existsSync(copiedAbs) },
  second: { file: second.item.file, exists: fs.existsSync(secondAbs) },
  uniqueNames: first.item.file !== second.item.file,
  total: list.total,
}, null, 2))
