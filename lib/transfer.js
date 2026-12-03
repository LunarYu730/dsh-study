/**
 * 题目/试卷导入导出的纯工具（从 service.js 拆出）：
 * CSV 转义/解析（引号、逗号、换行）、题目与试卷表头/序列化、结构化字段清单。
 * 文件落盘、校验、去重与来源重置仍在 service.js。
 */

  export const TRANSFER_FORMATS = ['json', 'csv']

  export function csvEscape (value) {
    const text = value === undefined || value === null ? '' : String(value)
    if (text === '') return ''
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
  }

  export function parseCsvTable (text) {
    const source = String(text || '').replace(/^\ufeff/, '')
    const rows = []
    let row = []
    let field = ''
    let quoted = false
    for (let index = 0; index < source.length; index += 1) {
      const ch = source[index]
      if (quoted) {
        if (ch === '"') {
          if (source[index + 1] === '"') { field += '"'; index += 1 } else quoted = false
        } else field += ch
      } else if (ch === '"') {
        quoted = true
      } else if (ch === ',') {
        row.push(field)
        field = ''
      } else if (ch === '\n') {
        row.push(field)
        rows.push(row)
        row = []
        field = ''
      } else if (ch !== '\r') {
        field += ch
      }
    }
    if (field !== '' || row.length > 0) { row.push(field); rows.push(row) }
    return rows.filter(cells => cells.some(cell => String(cell).trim() !== ''))
  }

  export const QUESTION_CSV_HEADERS = [
    'id', 'subject', 'point', 'kind', 'difficulty', 'points', 'blank', 'stem', 'options', 'answer', 'analysis',
    'passageId', 'evidence', 'rubric', 'math', 'tech', 'code', 'sourceType', 'sourceMeta', 'sourceVerify', 'audit',
    'lifecycle', 'version', 'hash',
  ]
  export const STRUCTURED_QUESTION_FIELDS = ['options', 'evidence', 'rubric', 'math', 'tech', 'code', 'sourceMeta', 'sourceVerify', 'audit']

  export function questionsCsv (rows) {
    const lines = [QUESTION_CSV_HEADERS.join(',')]
    for (const row of rows) {
      lines.push(QUESTION_CSV_HEADERS.map(key => {
        const value = row[key]
        if (value === undefined || value === null) return ''
        if (STRUCTURED_QUESTION_FIELDS.includes(key)) return csvEscape(JSON.stringify(value))
        return csvEscape(value)
      }).join(','))
    }
    return '\ufeff' + lines.join('\r\n')
  }

  export function papersCsv (rows) {
    const headers = ['id', 'title', 'subject', 'kind', 'status', 'fullScore', 'realScore', 'itemCount', 'gapCount', 'auditPolicy', 'blueprint', 'file', 'createdAt', 'updatedAt']
    const lines = [headers.join(',')]
    for (const row of rows) {
      lines.push(headers.map(key => {
        const value = row[key]
        if (value === undefined || value === null) return ''
        return csvEscape(value)
      }).join(','))
    }
    return '\ufeff' + lines.join('\r\n')
  }
