/**
 * 日志脱敏：插件日志不打印完整用户路径、不打印题干/答案，错误堆栈截断。
 * 只用于日志，不改变 API 返回给用户的错误信息。
 */

const MAX_LENGTH = 300

const WINDOWS_PATH = /\b[A-Za-z]:[\\/][^\s"'<>|]+/g
const POSIX_HOME_PATH = /(^|[\s("'=:])\/(?:home|Users|root|private|var|tmp)\/[^\s"'<>|]+/g

function tail (value) {
  const parts = String(value).split(/[\\/]/).filter(Boolean)
  return parts.length > 0 ? parts[parts.length - 1] : ''
}

export function redactPath (value) {
  const text = String(value === undefined || value === null ? '' : value)
  if (text === '') return ''
  const windows = text.replace(WINDOWS_PATH, match => '…/' + tail(match))
  const posix = windows.replace(POSIX_HOME_PATH, (match, prefix) => prefix + '…/' + tail(match.slice(prefix.length)))
  return truncate(posix)
}

export function redactText (value) {
  return truncate(redactPath(value))
}

export function redactError (error) {
  const text = error && (error.stack || error.message) ? String(error.stack || error.message) : String(error || '')
  return redactText(text)
}

export function truncate (value, max = MAX_LENGTH) {
  const text = String(value === undefined || value === null ? '' : value)
  return text.length > max ? text.slice(0, max) + '…' : text
}
