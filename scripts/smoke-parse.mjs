import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { zipSync, strToU8 } from 'fflate'
const { parseFile, parsePastedText } = await import(new URL('../lib/parse.js', import.meta.url).href)
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-parse-smoke-'))
const textFile = path.join(dir, 'a.txt')
await fs.writeFile(textFile, '第一段\n\n第二段', 'utf8')
const text = await parseFile(textFile)
if (text.kind !== 'text' || text.blocks.length !== 2) throw new Error('文本解析失败')
const docxFile = path.join(dir, 'a.docx')
const docXml = '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>标题一</w:t></w:r></w:p><w:p><w:r><w:t>正文段落</w:t></w:r></w:p></w:body></w:document>'
const zip = zipSync({
  '[Content_Types].xml': strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
  '_rels/.rels': strToU8('<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
  'word/document.xml': strToU8(docXml),
})
await fs.writeFile(docxFile, Buffer.from(zip))
const docx = await parseFile(docxFile)
if (docx.kind !== 'docx' || docx.blocks[0].type !== 'heading' || docx.blocks[0].text !== '标题一') throw new Error('docx 解析失败')
await fs.writeFile(path.join(dir, 'x.bin'), 'x')
let badType = null
try { await parseFile(path.join(dir, 'x.bin')) } catch (e) { badType = e.code }
const pasted = await parsePastedText('段落一\n\n段落二', '粘贴')
if (pasted.blocks.length !== 2) throw new Error('粘贴解析失败')
console.log('ok parse smoke', JSON.stringify({ text: text.blocks.length, docx: docx.blocks.length, badType }))