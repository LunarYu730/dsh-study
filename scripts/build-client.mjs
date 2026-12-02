/**
 * 把 client-src/boot.js + client-src/parts/*.js 组装成 client.js。
 *
 * 为什么不是普通 ESM 拆分：DSH 浏览器的 ModuleLoader 不支持相对路径 require，
 * 客户端插件只能提供一个 client.js。因此沿用「同作用域函数片段 + 构建拼接」的
 * 方式：每个 part 是普通函数/常量声明，共享 factory 作用域，按 marker 顺序注入。
 *
 * 用法：npm run build:client
 * 校验：node scripts/check-client-build.mjs（CI/测试里比对 client.js 是否最新）
 */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const root = path.resolve(import.meta.dirname, '..')
const bootPath = path.join(root, 'client-src', 'boot.js')
const partsDir = path.join(root, 'client-src', 'parts')
const outputPath = path.join(root, 'client.js')

/** 生成 client.js 文本（不写盘）。 */
export function generateClient () {
  let text = fs.readFileSync(bootPath, 'utf8')
  const names = fs.readdirSync(partsDir)
    .filter(name => name.endsWith('.js'))
    .map(name => path.basename(name, '.js'))
    .sort()
  for (const name of names) {
    const marker = '    // [[PART:' + name + ']]'
    if (!text.includes(marker)) throw new Error('client-src/boot.js 缺少片段标记：' + marker)
    const part = fs.readFileSync(path.join(partsDir, name + '.js'), 'utf8').replace(/\n+$/, '')
    text = text.replace(marker, part)
  }
  const unresolved = text.match(/\[\[PART:[a-z0-9-]+\]\]/g)
  if (unresolved) throw new Error('有片段标记没有对应文件：' + unresolved.join(', '))
  return text
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const text = generateClient()
  fs.writeFileSync(outputPath, text, 'utf8')
  const parts = fs.readdirSync(partsDir).filter(name => name.endsWith('.js')).length
  console.log('client.js 已生成：' + parts + ' 个片段，' + Buffer.byteLength(text) + ' 字节')
}
