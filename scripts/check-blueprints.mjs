/**
 * 蓝图配置门禁：所有蓝图必须有年份/考纲版本/来源依据，题型题量分值合法。
 * 用法：node scripts/check-blueprints.mjs
 */
import { EXAM_BLUEPRINTS } from '../lib/blueprints.js'
import { auditBlueprint } from '../lib/blueprints.js'

const entries = Object.values(EXAM_BLUEPRINTS)
const report = []
for (const blueprint of entries) {
  const problems = auditBlueprint(blueprint)
  report.push({ id: blueprint.id, problems })
}
const failed = report.filter(item => item.problems.length > 0)
console.log(JSON.stringify({ blueprints: entries.length, report, failed: failed.length }, null, 2))
process.exit(entries.length > 0 && failed.length === 0 ? 0 : 1)
