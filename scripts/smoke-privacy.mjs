/**
 * P3-5 隐私与日志脱敏：
 * - redactPath/redactText/redactError：日志不出现本机用户路径，长文本截断
 * - 离线模式：settings.network=false 或 DSH_STUDY_OFFLINE=1 时联网导入直接拒绝
 */
import assert from 'node:assert/strict'
import { createStudyService } from '../lib/service.js'
import { redactError, redactPath, redactText } from '../lib/log.js'

process.env.DSH_STUDY_OFFLINE = '1'

// 1. 日志脱敏
const windowsPath = 'C:\\Users\\alice\\Desktop\\错题集\\题库\\q.jsonl'
const maskedWindows = redactPath(windowsPath)
if (maskedWindows.includes('alice') || maskedWindows.includes('Users')) throw new Error('Windows 路径未脱敏：' + maskedWindows)
if (!maskedWindows.includes('q.jsonl')) throw new Error('脱敏后应保留文件名：' + maskedWindows)

const posixPath = '/home/alice/study/data/words.jsonl'
const maskedPosix = redactPath(posixPath)
if (maskedPosix.includes('alice')) throw new Error('POSIX 路径未脱敏：' + maskedPosix)
if (!maskedPosix.includes('words.jsonl')) throw new Error('脱敏后应保留文件名：' + maskedPosix)

const longText = redactText('x'.repeat(400))
if (!longText.endsWith('…') || longText.length > 310) throw new Error('长文本未截断')
const stack = redactError(new Error('读取失败：' + windowsPath))
if (stack.includes('alice')) throw new Error('错误堆栈未脱敏：' + stack)

// 2. 离线模式：联网导入拒绝（不会真的发请求）
const libraryRoot = process.argv[2]
const service = createStudyService({ logger: { info () {}, warn () {} }, config: { libraryRoot } })
async function expectOffline (fn, label) {
  try {
    await fn()
    throw new Error(label + '：应拒绝联网')
  } catch (error) {
    if (!error || error.code !== 'offline') throw error
  }
}
await expectOffline(() => service.importWordBank({ url: 'https://example.invalid/words.txt' }), '环境变量离线')

const off = await service.updateNetworkSetting({ enabled: false })
if (off.network !== false) throw new Error('设置关闭联网失败')
await expectOffline(() => service.importWordBank({ url: 'https://example.invalid/words.txt' }), '设置离线')

const on = await service.updateNetworkSetting({ enabled: true })
if (on.network !== true) throw new Error('设置开启联网失败')

// 3. 健康检查暴露当前联网状态（供页面提示）
const health = await service.health()
assert.equal(typeof health.network, 'boolean')
assert.equal(health.network, false, 'DSH_STUDY_OFFLINE=1 应覆盖设置')

console.log(JSON.stringify({
  redact: { windows: maskedWindows, posix: maskedPosix, truncated: longText.length },
  offline: { env: true, setting: true, healthNetwork: false },
}, null, 2))
