/**
 * 把 dsh-study 加进 DSH profile：dependencies + dsh.profile.bundles。
 * 用法：node patch-profile.mjs <profileDir> add|remove [spec]
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// 默认 spec 用仓库自身位置，避免写死本机路径
const repoDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const defaultSpec = 'file:' + repoDir.split(path.sep).join('/')

const [profileDir, action, spec] = process.argv.slice(2)
if (!profileDir || !action) {
  console.error('usage: node patch-profile.mjs <profileDir> add|remove [spec]')
  process.exit(2)
}
const file = path.join(profileDir, 'package.json')
const pkg = JSON.parse(fs.readFileSync(file, 'utf8'))
pkg.dependencies = pkg.dependencies && typeof pkg.dependencies === 'object' ? pkg.dependencies : {}
pkg.dsh = pkg.dsh && typeof pkg.dsh === 'object' ? pkg.dsh : {}
pkg.dsh.profile = pkg.dsh.profile && typeof pkg.dsh.profile === 'object' ? pkg.dsh.profile : {}
const bundles = Array.isArray(pkg.dsh.profile.bundles) ? pkg.dsh.profile.bundles : []
const without = bundles.filter(name => name !== 'dsh-study')

if (action === 'add') {
  pkg.dependencies['dsh-study'] = spec || defaultSpec
  without.push('dsh-study')
} else {
  delete pkg.dependencies['dsh-study']
}
pkg.dsh.profile.bundles = without
fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n', 'utf8')
console.log(JSON.stringify({ action, bundles: pkg.dsh.profile.bundles, dependency: pkg.dependencies['dsh-study'] ?? null }))
