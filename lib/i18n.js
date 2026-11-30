/**
 * 极简 i18n：locale/*.json，缺键回落中文（源语言）。
 * 页面只取自己需要的字典，宿主不做任何翻译逻辑。
 */
import fs from 'node:fs/promises'
import path from 'node:path'

const cache = new Map()
const SUPPORTED = ['zh', 'en']
const FALLBACK = 'zh'

function localeDir () {
  return path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'locale')
}

export function supportedLocales () {
  return SUPPORTED.slice()
}

export async function loadLocale (lang) {
  const wanted = SUPPORTED.includes(String(lang)) ? String(lang) : FALLBACK
  if (cache.has(wanted)) return cache.get(wanted)
  const read = async (key) => {
    try {
      return JSON.parse(await fs.readFile(path.join(localeDir(), key + '.json'), 'utf8'))
    } catch {
      return {}
    }
  }
  const base = await read(FALLBACK)
  const dict = wanted === FALLBACK ? base : { ...base, ...(await read(wanted)) }
  cache.set(wanted, dict)
  return dict
}
