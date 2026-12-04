/**
 * 最小 DOCX 写入器：ZIP（zlib deflate）+ 三个必要 XML 部件，不依赖任何第三方包。
 * 只覆盖听写纸需要的排版：标题、说明、表格、单元格。
 */
import zlib from 'node:zlib'

const CRC_TABLE = (() => {
  const table = new Int32Array(256)
  for (let i = 0; i < 256; i += 1) {
    let value = i
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    table[i] = value
  }
  return table
})()

function crc32 (buffer) {
  let crc = -1
  for (let i = 0; i < buffer.length; i += 1) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buffer[i]) & 0xff]
  }
  return (crc ^ -1) >>> 0
}

function zipStore (files) {
  const chunks = []
  const entries = []
  let offset = 0
  for (const file of files) {
    const data = Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data, 'utf8')
    const deflated = zlib.deflateRawSync(data, { level: 6 })
    const name = Buffer.from(file.name, 'utf8')
    const crc = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(8, 8)
    local.writeUInt16LE(0, 10)
    local.writeUInt16LE(0, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(deflated.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(name.length, 26)
    local.writeUInt16LE(0, 28)
    chunks.push(local, name, deflated)
    entries.push({ crc, comp: deflated.length, uncomp: data.length, name, offset })
    offset += local.length + name.length + deflated.length
  }
  const centralStart = offset
  let centralSize = 0
  for (const entry of entries) {
    const head = Buffer.alloc(46)
    head.writeUInt32LE(0x02014b50, 0)
    head.writeUInt16LE(20, 4)
    head.writeUInt16LE(20, 6)
    head.writeUInt16LE(0x0800, 8)
    head.writeUInt16LE(8, 10)
    head.writeUInt16LE(0, 12)
    head.writeUInt16LE(0, 14)
    head.writeUInt32LE(entry.crc, 16)
    head.writeUInt32LE(entry.comp, 20)
    head.writeUInt32LE(entry.uncomp, 24)
    head.writeUInt16LE(entry.name.length, 28)
    head.writeUInt16LE(0, 30)
    head.writeUInt16LE(0, 32)
    head.writeUInt16LE(0, 34)
    head.writeUInt16LE(0, 36)
    head.writeUInt32LE(0, 38)
    head.writeUInt32LE(entry.offset, 42)
    chunks.push(head, entry.name)
    centralSize += head.length + entry.name.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(0, 4)
  end.writeUInt16LE(0, 6)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralSize, 12)
  end.writeUInt32LE(centralStart, 16)
  end.writeUInt16LE(0, 20)
  chunks.push(end)
  return Buffer.concat(chunks)
}

export function buildZip (files) {
  return zipStore(files)
}

/**
 * 读回本插件 buildZip 写出的 zip（stored/deflate 条目、UTF-8 文件名、无数据描述符）。
 * 只做解析，不落盘；不是通用 zip 解压器（不支持 zip64/加密）。
 */
export function readZip (buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)
  if (buf.length < 22) throw new Error('不是合法 zip（太短）')
  // 从尾部找 EOCD（允许最大 64KB 注释）
  const scanStart = Math.max(0, buf.length - 22 - 65535)
  let eocd = -1
  for (let i = buf.length - 22; i >= scanStart; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('找不到 zip 结束标记')
  const count = buf.readUInt16LE(eocd + 10)
  const centralStart = buf.readUInt32LE(eocd + 16)
  const entries = []
  let cursor = centralStart
  for (let index = 0; index < count; index += 1) {
    if (buf.readUInt32LE(cursor) !== 0x02014b50) throw new Error('zip 目录损坏')
    const method = buf.readUInt16LE(cursor + 10)
    const comp = buf.readUInt32LE(cursor + 20)
    const uncomp = buf.readUInt32LE(cursor + 24)
    const nameLen = buf.readUInt16LE(cursor + 28)
    const extraLen = buf.readUInt16LE(cursor + 30)
    const commentLen = buf.readUInt16LE(cursor + 32)
    const offset = buf.readUInt32LE(cursor + 42)
    const name = buf.slice(cursor + 46, cursor + 46 + nameLen).toString('utf8')
    cursor += 46 + nameLen + extraLen + commentLen
    if (buf.readUInt32LE(offset) !== 0x04034b50) throw new Error('zip 条目头损坏：' + name)
    const localNameLen = buf.readUInt16LE(offset + 26)
    const localExtraLen = buf.readUInt16LE(offset + 28)
    const start = offset + 30 + localNameLen + localExtraLen
    const raw = buf.slice(start, start + comp)
    const data = method === 8 ? zlib.inflateRawSync(raw) : (method === 0 ? raw : null)
    if (data === null) throw new Error('不支持的压缩方式：' + method)
    if (data.length !== uncomp) throw new Error('zip 解压后长度不符：' + name)
    entries.push({ name, data })
  }
  return entries
}

function escapeXml (value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function run (text, options = {}) {
  const bold = options.bold ? '<w:b/>' : ''
  const size = options.size ? '<w:sz w:val="' + options.size + '"/><w:szCs w:val="' + options.size + '"/>' : ''
  const color = options.color ? '<w:color w:val="' + options.color + '"/>' : ''
  const font = options.font ? '<w:rFonts w:ascii="' + options.font + '" w:hAnsi="' + options.font + '" w:eastAsia="' + options.font + '"/>' : ''
  return '<w:r><w:rPr>' + font + bold + size + color + '</w:rPr><w:t xml:space="preserve">' + escapeXml(text) + '</w:t></w:r>'
}

function paragraph (text, options = {}) {
  const props = []
  if (options.align) props.push('<w:jc w:val="' + options.align + '"/>')
  if (options.spacingBefore !== undefined || options.spacingAfter !== undefined || options.line !== undefined) {
    props.push('<w:spacing'
      + (options.spacingBefore !== undefined ? ' w:before="' + options.spacingBefore + '"' : '')
      + (options.spacingAfter !== undefined ? ' w:after="' + options.spacingAfter + '"' : '')
      + (options.line !== undefined ? ' w:line="' + options.line + '" w:lineRule="auto"' : '')
      + '/>')
  }
  if (options.firstLine) props.push('<w:ind w:firstLineChars="' + options.firstLine + '"/>')
  return '<w:p><w:pPr>' + props.join('') + '</w:pPr>' + run(text, options) + '</w:p>'
}

function cell (content, widthTwips, options = {}) {
  const shade = options.shade ? '<w:shd w:val="clear" w:fill="' + options.shade + '"/>' : ''
  return '<w:tc><w:tcPr><w:tcW w:w="' + widthTwips + '" w:type="dxa"/>' + shade + '</w:tcPr>'
    + '<w:p><w:pPr><w:spacing w:after="0"/></w:pPr>' + run(content, options) + '</w:p></w:tc>'
}

/**
 * 听写纸：A4，两列（中文提示 / 书写格），一页 20 词。
 * words: [{ word, meaning }]
 */
/** 试卷三套版式（内容与版式分离）：真实考试 / 日常训练 / 答案解析。 */
export const PAPER_LAYOUTS = {
  exam: { label: '真实考试', font: '宋体', titleSize: 34, subtitleSize: 19, bodySize: 21, mutedSize: 18, spacingAfter: 60, line: 300, margin: 1247, pageNumbers: true },
  daily: { label: '日常训练', font: '宋体', titleSize: 32, subtitleSize: 20, bodySize: 22, mutedSize: 19, spacingAfter: 120, line: 360, margin: 1418, pageNumbers: true },
  answer: { label: '答案解析', font: '宋体', titleSize: 32, subtitleSize: 20, bodySize: 21, mutedSize: 19, spacingAfter: 100, line: 320, margin: 1418, pageNumbers: true },
}

const FOOTER_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  + '<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
  + '<w:p><w:pPr><w:jc w:val="center"/></w:pPr>'
  + '<w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r>'
  + '<w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>'
  + '<w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r>'
  + '<w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r>'
  + '<w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>'
  + '</w:p></w:ftr>'

/** 用指定模板生成试卷 Word（不依赖 buildBlocksDocx 的通用样式）。 */
export function buildPaperDocx ({ title = '试卷', subtitle = '', blocks = [], template = 'exam' }) {
  const layout = PAPER_LAYOUTS[template] || PAPER_LAYOUTS.exam
  const contentWidth = 11906 - layout.margin * 2
  const rows = []
  rows.push(paragraph(title, { bold: true, size: layout.titleSize, align: 'center', font: layout.font, spacingAfter: 120 }))
  if (subtitle) rows.push(paragraph(subtitle, { size: layout.subtitleSize, align: 'center', color: '555555', font: layout.font, spacingAfter: 220 }))
  for (const block of blocks) {
    if (!block) continue
    if (block.type === 'heading') {
      rows.push(paragraph(block.text, { bold: true, size: layout.subtitleSize + 3, font: layout.font, spacingBefore: 220, spacingAfter: 100 }))
    } else if (block.type === 'text') {
      rows.push(paragraph(block.text, { size: layout.bodySize, font: layout.font, spacingAfter: layout.spacingAfter, line: layout.line }))
    } else if (block.type === 'muted') {
      rows.push(paragraph(block.text, { size: layout.mutedSize, color: '666666', font: layout.font, spacingAfter: layout.spacingAfter, line: layout.line }))
    } else if (block.type === 'divider') {
      rows.push(paragraph('', { spacingAfter: 140 }))
    } else if (block.type === 'table') {
      const cols = Math.max(1, (block.headers || []).length)
      const colW = Math.floor(contentWidth / cols)
      const tableRows = ['<w:tr>' + block.headers.map(head => cell(head, colW, { bold: true, shade: 'F0F2F5', font: layout.font })).join('') + '</w:tr>']
      for (const row of block.rows || []) tableRows.push('<w:tr>' + row.map(value => cell(String(value ?? ''), colW, { font: layout.font })).join('') + '</w:tr>')
      const grid = new Array(cols).fill('<w:gridCol w:w="' + colW + '"/>').join('')
      rows.push('<w:tbl><w:tblPr><w:tblW w:w="' + (colW * cols) + '" w:type="dxa"/><w:tblBorders>'
        + '<w:top w:val="single" w:sz="6" w:color="BFBFBF"/><w:left w:val="single" w:sz="6" w:color="BFBFBF"/>'
        + '<w:bottom w:val="single" w:sz="6" w:color="BFBFBF"/><w:right w:val="single" w:sz="6" w:color="BFBFBF"/>'
        + '<w:insideH w:val="single" w:sz="6" w:color="BFBFBF"/><w:insideV w:val="single" w:sz="6" w:color="BFBFBF"/>'
        + '</w:tblBorders></w:tblPr><w:tblGrid>' + grid + '</w:tblGrid>' + tableRows.join('') + '</w:tbl>')
      rows.push(paragraph('', { spacingAfter: 80 }))
    }
  }
  const footerRef = layout.pageNumbers ? '<w:footerReference w:type="default" r:id="rId2"/>' : ''
  const documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    + '<w:body>' + rows.join('')
    + '<w:sectPr>' + footerRef + '<w:pgSz w:w="11906" w:h="16838"/>'
    + '<w:pgMar w:top="' + layout.margin + '" w:right="' + layout.margin + '" w:bottom="' + layout.margin + '" w:left="' + layout.margin + '" w:header="720" w:footer="720" w:gutter="0"/>'
    + '</w:sectPr></w:body></w:document>'
  const files = [
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
      + (layout.pageNumbers ? '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : '')
      + '</Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
    { name: 'word/document.xml', data: documentXml },
  ]
  if (layout.pageNumbers) {
    files.push({ name: 'word/_rels/document.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>' })
    files.push({ name: 'word/footer1.xml', data: FOOTER_XML })
  }
  return zipStore(files)
}

export function buildDictationDocx ({ title = '英语单词听写纸', subtitle = '', words = [] }) {
  const contentWidth = 9026
  const half = Math.floor(contentWidth / 2)
  const rows = []
  const perPage = 20
  const pages = []
  for (let i = 0; i < words.length; i += perPage) pages.push(words.slice(i, i + perPage))
  if (pages.length === 0) pages.push([])

  pages.forEach((pageWords, pageIndex) => {
    if (pageIndex > 0) rows.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')
    rows.push(paragraph(title + (pages.length > 1 ? '（第 ' + (pageIndex + 1) + ' 页）' : ''), { bold: true, size: 32, align: 'center', spacingAfter: 120 }))
    if (subtitle) rows.push(paragraph(subtitle, { size: 20, align: 'center', color: '666666', spacingAfter: 200 }))
    const tableRows = []
    for (let index = 0; index < pageWords.length; index += 1) {
      const item = pageWords[index]
      const no = pageIndex * perPage + index + 1
      tableRows.push('<w:tr>'
        + cell(String(no) + '. ' + (item.meaning || ''), half, { shade: 'F5F7FA' })
        + cell('', half)
        + '</w:tr>')
    }
    rows.push('<w:tbl><w:tblPr><w:tblW w:w="' + (half * 2) + '" w:type="dxa"/>'
      + '<w:tblBorders>'
      + '<w:top w:val="single" w:sz="6" w:color="BFBFBF"/>'
      + '<w:left w:val="single" w:sz="6" w:color="BFBFBF"/>'
      + '<w:bottom w:val="single" w:sz="6" w:color="BFBFBF"/>'
      + '<w:right w:val="single" w:sz="6" w:color="BFBFBF"/>'
      + '<w:insideH w:val="single" w:sz="6" w:color="BFBFBF"/>'
      + '<w:insideV w:val="single" w:sz="6" w:color="BFBFBF"/>'
      + '</w:tblBorders></w:tblPr><w:tblGrid>'
      + '<w:gridCol w:w="' + half + '"/><w:gridCol w:w="' + half + '"/>'
      + '</w:tblGrid>' + tableRows.join('') + '</w:tbl>')
    rows.push('<w:p><w:pPr><w:spacing w:before="240"/></w:pPr>'
      + run('书写提示：只写英文单词，连字符与复数形式写完整。', { size: 18, color: '888888' })
      + '</w:p>')
  })

  const documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
    + '<w:body>' + rows.join('')
    + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>'
    + '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="720" w:footer="720" w:gutter="0"/>'
    + '</w:sectPr></w:body></w:document>'

  const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
    + '</Types>'

  const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
    + '</Relationships>'

  return zipStore([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rels },
    { name: 'word/document.xml', data: documentXml },
  ])
}
/**
 * 通用文档：标题 + 副标题 + 块（heading / text / muted / table / divider）。
 * 错题本、周报都用它拼，避免再写一套 OOXML。
 */
export function buildBlocksDocx ({ title = '文档', subtitle = '', blocks = [] }) {
  const contentWidth = 9026
  const rows = []
  rows.push(paragraph(title, { bold: true, size: 34, align: 'center', spacingAfter: 120 }))
  if (subtitle) rows.push(paragraph(subtitle, { size: 20, align: 'center', color: '666666', spacingAfter: 240 }))

  for (const block of blocks) {
    if (!block) continue
    if (block.type === 'heading') {
      rows.push(paragraph(block.text, { bold: true, size: 26, spacingAfter: 120 }))
    } else if (block.type === 'text') {
      rows.push(paragraph(block.text, { size: 21, spacingAfter: 80 }))
    } else if (block.type === 'muted') {
      rows.push(paragraph(block.text, { size: 18, color: '888888', spacingAfter: 80 }))
    } else if (block.type === 'divider') {
      rows.push(paragraph('', { spacingAfter: 140 }))
    } else if (block.type === 'table') {
      const cols = Math.max(1, (block.headers || []).length)
      const colW = Math.floor(contentWidth / cols)
      const tableRows = ['<w:tr>' + block.headers.map(head => cell(head, colW, { bold: true, shade: 'F0F2F5' })).join('') + '</w:tr>']
      for (const row of block.rows || []) {
        const cells = row.map(value => cell(String(value ?? ''), colW)).join('')
        tableRows.push('<w:tr>' + cells.padEnd(0) + '</w:tr>')
      }
      const grid = new Array(cols).fill('<w:gridCol w:w="' + colW + '"/>').join('')
      rows.push('<w:tbl><w:tblPr><w:tblW w:w="' + (colW * cols) + '" w:type="dxa"/>'
        + '<w:tblBorders>'
        + '<w:top w:val="single" w:sz="6" w:color="BFBFBF"/>'
        + '<w:left w:val="single" w:sz="6" w:color="BFBFBF"/>'
        + '<w:bottom w:val="single" w:sz="6" w:color="BFBFBF"/>'
        + '<w:right w:val="single" w:sz="6" w:color="BFBFBF"/>'
        + '<w:insideH w:val="single" w:sz="6" w:color="BFBFBF"/>'
        + '<w:insideV w:val="single" w:sz="6" w:color="BFBFBF"/>'
        + '</w:tblBorders></w:tblPr><w:tblGrid>' + grid + '</w:tblGrid>' + tableRows.join('') + '</w:tbl>')
      rows.push(paragraph('', { spacingAfter: 80 }))
    }
  }

  const documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
    + '<w:body>' + rows.join('')
    + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>'
    + '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="720" w:footer="720" w:gutter="0"/>'
    + '</w:sectPr></w:body></w:document>'

  const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
    + '</Types>'

  const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
    + '</Relationships>'

  return zipStore([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rels },
    { name: 'word/document.xml', data: documentXml },
  ])
}
