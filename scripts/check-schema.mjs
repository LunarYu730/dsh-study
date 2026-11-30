import path from 'node:path'
import { pathToFileURL } from 'node:url'

// 仓库根目录由脚本位置推出，不写死任何人的本机路径
const repoRoot = path.resolve(import.meta.dirname, '..')
const mod = await import(pathToFileURL(path.join(repoRoot, 'index.js')).href)
const tools = []
const ctx = {
  logger: { info() {}, warn() {}, error() {} },
  get: () => undefined,
  webServer: { register: () => () => {} },
  tools: { register: (tool) => { tools.push(tool); return () => {} } },
  effect: (fn) => { const d = fn(); return () => { if (typeof d === 'function') d() } },
}
mod.apply(ctx, {})
const problems = []
function checkSchema (node, path) {
  if (!node || typeof node !== 'object') { problems.push(path + ': not an object'); return }
  if (!('type' in node) && !('anyOf' in node) && !('oneOf' in node)) problems.push(path + ': missing type')
  if (node.type === 'array' && !node.items) problems.push(path + ': array without items')
  if (node.type === 'array') checkSchema(node.items, path + '.items')
  if (node.type === 'object' && node.properties) {
    for (const key of Object.keys(node.properties)) checkSchema(node.properties[key], path + '.properties.' + key)
  }
}
for (const tool of tools) {
  const p = tool.parameters
  if (!p || p.type !== 'object') problems.push(tool.name + ': parameters is not {type:object}')
  else {
    if (!p.properties || typeof p.properties !== 'object') problems.push(tool.name + ': properties missing')
    if (p.required !== undefined && !Array.isArray(p.required)) problems.push(tool.name + ': required is not array')
    if (Array.isArray(p.required)) for (const key of p.required) if (!p.properties || !(key in p.properties)) problems.push(tool.name + ': required key not in properties: ' + key)
    for (const key of Object.keys(p.properties || {})) {
      const spec = p.properties[key]
      if (spec && 'required' in spec) problems.push(tool.name + '.' + key + ': property still carries required flag')
      if (JSON.stringify(spec).includes('"required":true')) problems.push(tool.name + '.' + key + ': nested required:true remains')
      checkSchema(spec, tool.name + '.' + key)
    }
  }
  if (!tool.output || !tool.output.schema || typeof tool.output.render !== 'function') problems.push(tool.name + ': output {schema,render} missing')
}
console.log(JSON.stringify({ tools: tools.length, problems: problems.slice(0, 20), problemCount: problems.length }, null, 1))
process.exit(problems.length === 0 ? 0 : 1)