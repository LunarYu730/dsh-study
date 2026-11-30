/**
 * 在 profile 的 node_modules 里给工作区里的 bundle 建 junction（Windows 免管理员）。
 * 用法：node link.mjs <targetDir> <linkPath>
 */
import fs from 'node:fs'

const [target, linkPath] = process.argv.slice(2)
if (!target || !linkPath) {
  console.error('usage: node link.mjs <targetDir> <linkPath>')
  process.exit(2)
}
if (fs.existsSync(linkPath)) {
  console.log('link already exists: ' + linkPath)
  process.exit(0)
}
fs.mkdirSync(linkPath.split(/[\\/]/).slice(0, -1).join('/'), { recursive: true })
fs.symlinkSync(target, linkPath, 'junction')
const stat = fs.statSync(linkPath)
console.log('linked ' + linkPath + ' -> ' + target + ' (isDirectory=' + stat.isDirectory() + ')')
