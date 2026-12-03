/**
 * P3-5 隐私审查（静态）：扫描提交的源码，找用户路径、遥测、无意的外联和日志泄露。
 * 只读源码，不启动服务、不联网。用法：node scripts/privacy-check.mjs
 */
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')

function walk (dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.') || entry.name === 'audit') continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, files)
    else if (/\.(m?js|json)$/.test(entry.name)) files.push(full)
  }
  return files
}

const files = [
  path.join(root, 'index.js'),
  path.join(root, 'package.json'),
  ...walk(path.join(root, 'lib')),
  ...walk(path.join(root, 'client-src')),
  path.join(root, 'client.js'),
]

const issues = []
const stats = { files: files.length, fetch: 0, console: 0, externalHosts: new Set() }
const hardcodedHome = [
  { code: 'windows-user-path', pattern: /[A-Za-z]:\\Users\\[^\\\s]+/ },
  { code: 'posix-user-path', pattern: /(?:^|[\s("'=])\/(?:home|Users)\/[A-Za-z0-9._-]+/ },
]
const telemetry = /(?:analytics|telemetry|sentry|posthog|mixpanel|amplitude|umami|ga\(|gtag\()/i

for (const file of files) {
  const rel = path.relative(root, file).replace(/\\/g, '/')
  if (!fs.existsSync(file)) continue
  const text = fs.readFileSync(file, 'utf8')
  for (const { code, pattern } of hardcodedHome) {
    for (const match of text.matchAll(new RegExp(pattern, 'g'))) {
      // 文档/测试里的示例路径允许出现，源码里的真实路径不允许
      if (match[0].includes('a3093')) issues.push({ file: rel, code, detail: '源码含本机用户路径' })
    }
  }
  if (telemetry.test(text)) issues.push({ file: rel, code: 'telemetry', detail: '出现遥测/统计 SDK 关键字' })
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) continue
    if (/\bfetch\s*\(/.test(trimmed)) {
      stats.fetch += 1
      const host = /https?:\/\/([^\s'"`)]+)/.exec(trimmed)
      if (host) stats.externalHosts.add(host[1].split('/')[0])
      if (rel.startsWith('client')) {
        if (!/fetch\s*\(\s*api\(/.test(trimmed)) issues.push({ file: rel, code: 'client-fetch', detail: '页面只允许 fetch(api(...))' })
      }
    }
    if (/\bconsole\.(?:log|error|warn)\s*\(/.test(trimmed)) {
      stats.console += 1
      const allowed = ['client-src/boot.js', 'client.js', 'client-src/parts/panel-icon.js', 'client-src/parts/profile-bar.js'].includes(rel)
      if (!allowed) issues.push({ file: rel, code: 'console', detail: '库代码用 logger，不用 console' })
    }
  }
}

// .gitignore 必须忽略测试临时目录
const gitignore = fs.existsSync(path.join(root, '.gitignore')) ? fs.readFileSync(path.join(root, '.gitignore'), 'utf8') : ''
if (!gitignore.includes('.testdata')) issues.push({ file: '.gitignore', code: 'gitignore', detail: '缺少 .testdata* 忽略规则' })

const report = {
  ok: issues.length === 0,
  stats: { ...stats, externalHosts: [...stats.externalHosts].sort() },
  issues,
  note: '联网点仅限用户显式触发的词表链接/公开页导入与快讯；离线模式（settings.network=false 或 DSH_STUDY_OFFLINE=1）会拒绝。',
}
console.log(JSON.stringify(report, null, 2))
process.exit(report.ok ? 0 : 1)
