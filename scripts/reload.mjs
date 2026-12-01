/**
 * 让运行中的宿主重新挂载 dsh-study：把 patch 层那一行 disabled 翻 true→false，
 * 等宿主重挂后再轮询 /dsh-study/api/health 的 build 标记确认新代码生效。
 */
import fs from 'node:fs'
import path from 'node:path'

const profile = process.argv[2] ?? path.join(process.env.USERPROFILE ?? '', '.dsh', 'profiles', 'desktop')
const file = path.join(profile, 'cordis.patch.yml')
async function resolveHealthUrl () {
  const urls = []
  if (process.env.DSH_WEB_URL) urls.push(process.env.DSH_WEB_URL.replace(/\/$/, '') + '/dsh-study/api/health')
  if (process.env.DSH_WEB_PORT) urls.push('http://127.0.0.1:' + process.env.DSH_WEB_PORT + '/dsh-study/api/health')
  for (const base of ['http://127.0.0.1:58426', 'http://127.0.0.1:50525']) urls.push(base + '/dsh-study/api/health')
  for (const url of urls) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1500) })
      if (response.ok) return url
    } catch { /* 试下一个端口 */ }
  }
  return urls[urls.length - 1]
}
const healthUrl = await resolveHealthUrl()
// 目标 build 只能通过参数传入；写死会在每次改版本后误报 NOT_RELOADED。
// 不传参数时退化为「切换后宿主可达即算重载」，并把最终 build 打出来备查。
const TARGET_BUILD = process.argv[3] ?? null

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms))
async function health () {
  try {
    const response = await fetch(healthUrl, { signal: AbortSignal.timeout(5000) })
    return await response.json()
  } catch {
    return null
  }
}

const before = await health()
console.log('before: ' + (before ? before.version + ' / ' + before.build : 'unreachable'))

const original = fs.readFileSync(file, 'utf8')
const offText = original.replace(/^(- id: dsh-study\n  disabled: )false$/m, '$1true')
if (offText === original) {
  console.log('toggle target not found in ' + file)
  process.exit(1)
}
const onText = offText.replace(/^(- id: dsh-study\n  disabled: )true$/m, '$1false')

fs.writeFileSync(file, offText, 'utf8')
console.log('wrote disabled: true')
await wait(2500)
fs.writeFileSync(file, onText, 'utf8')
console.log('wrote disabled: false')

for (let round = 0; round < 12; round += 1) {
  await wait(2000)
  const current = await health()
  console.log('poll ' + round + ': ' + (current ? current.version + ' / ' + current.build : 'unreachable'))
  if (current && (TARGET_BUILD === null || current.build === TARGET_BUILD)) {
    console.log('RELOADED build=' + current.build)
    process.exit(0)
  }
}
console.log('NOT_RELOADED')
process.exit(3)
