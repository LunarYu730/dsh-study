/**
 * 单词与上下文查词的纯工具（从 service.js 拆出）：
 * 复习模式常量、拼写答案归一化、生词本查词的归一化与上下文去重。
 * 词表/生词本的读写与事件仍在 service.js。
 */

  export const WORD_MODES = ['spell', 'dictation', 'example', 'choice']
  export const WORD_MODE_TEXT = { spell: '拼写', dictation: '听写', example: '例句', choice: '选择' }
  export function normalizeWordAnswer (value) {
    return String(value ?? '').toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim()
  }

  export function normalizeLexiconWord (word) {
    return String(word || '')
      .trim()
      .replace(/^[^0-9A-Za-z\u4e00-\u9fa5']+|[^0-9A-Za-z\u4e00-\u9fa5']+$/g, '')
      .toLowerCase()
  }

  export function lexiconContextEntry (input) {
    const text = String((input && input.context) || '').replace(/\s+/g, ' ').trim().slice(0, 300)
    if (text === '') return null
    return {
      text,
      ...(input.passageId ? { passageId: String(input.passageId).slice(0, 64) } : {}),
      ...(input.source ? { source: String(input.source).slice(0, 40) } : {}),
      at: new Date().toISOString(),
    }
  }

  export function appendLexiconContext (contexts, entry) {
    const list = Array.isArray(contexts) ? contexts.slice() : []
    if (!entry) return list
    const duplicated = list.some(item => item && item.text === entry.text && String(item.passageId || '') === String(entry.passageId || ''))
    if (!duplicated) list.unshift(entry)
    return list.slice(0, 5)
  }

  /** 上下文查词：先查生词本，再查词库/今日词本；remember=true 时记录这次查词与上下文。 */
