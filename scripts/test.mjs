/**
 * 一键自检：跑全部离线 smoke（临时 DSH_HOME，不碰真实档案），最后跑 HTTP 端到端自检。
 * 用法：node scripts/test.mjs
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const work = path.join(root, '.testdata')
fs.rmSync(work, { recursive: true, force: true })
fs.mkdirSync(path.join(work, 'src'), { recursive: true })
fs.writeFileSync(path.join(work, 'src', 'demo.pdf'), 'PDF-PLACEHOLDER')
const image = process.env.TEST_IMAGE || ''

const cases = [
  ['smoke 归档+去重+回填', ['scripts/smoke.mjs', path.join(work, 'lib1'), image]],
  ['smoke 裁题+搜索+复习', ['scripts/smoke-split.mjs', path.join(work, 'lib2'), image]],
  ['smoke 编辑+旋转', ['scripts/smoke-edit.mjs', path.join(work, 'lib3'), image]],
  ['smoke 全量数据层', ['scripts/smoke-all.mjs', path.join(work, 'lib4')]],
  ['smoke L2/缩略图', ['scripts/smoke-media.mjs', path.join(work, 'lib5'), image]],
  ['smoke 资料复制', ['scripts/smoke-resource.mjs', path.join(work, 'lib6'), path.join(work, 'src', 'demo.pdf')]],
  ['smoke 题目人工审核（P0-2b）', ['scripts/smoke-review.mjs', path.join(work, 'lib7')]],
  ['smoke 组卷规则回归（P0-6）', ['scripts/smoke-paper.mjs', path.join(work, 'lib8')]],
  ['smoke 题库 schema v2 校验（P0-6）', ['scripts/smoke-schema.mjs', path.join(work, 'lib9')]],
  ['smoke 备份/恢复演练（P0-7）', ['scripts/smoke-backup.mjs', path.join(work, 'lib10')]],
  ['smoke 题目版本与卷快照（P0-3）', ['scripts/smoke-version.mjs', path.join(work, 'lib11')]],
  ['smoke 阅读文章与答案证据（P0-4）', ['scripts/smoke-passage.mjs', path.join(work, 'lib12')]],
  ['smoke 学习事件与指标口径（P1）', ['scripts/smoke-events.mjs', path.join(work, 'lib13')]],
  ['smoke 推荐可解释与反馈（P1）', ['scripts/smoke-feed.mjs', path.join(work, 'lib14')]],
  ['smoke 冲刺学习块计时（P1）', ['scripts/smoke-sprint.mjs', path.join(work, 'lib15')]],
  ['smoke 错题诊断/提示/变式（P1）', ['scripts/smoke-explain.mjs', path.join(work, 'lib16')]],
  ['smoke 测评形成性/总结性（P1）', ['scripts/smoke-assessment.mjs', path.join(work, 'lib17')]],
  ['smoke 计划自适应建议（P1）', ['scripts/smoke-plan-adaptive.mjs', path.join(work, 'lib18')]],
  ['smoke 单词多模式（P1）', ['scripts/smoke-word-modes.mjs', path.join(work, 'lib19')]],
  ['smoke 资料溯源（P1）', ['scripts/smoke-resource-trace.mjs', path.join(work, 'lib20')]],
  ['smoke AI 老师三模式（P1）', ['scripts/smoke-tutor.mjs', path.join(work, 'lib21')]],
  ['smoke 词表包 zip/zpk 导入（P1）', ['scripts/smoke-word-pack.mjs', path.join(work, 'lib22')]],
  ['smoke 题库生命周期（P0）', ['scripts/smoke-lifecycle.mjs', path.join(work, 'lib23')]],
  ['smoke 英语阅读/完形质量闸门（P2-1a）', ['scripts/smoke-english-quality.mjs', path.join(work, 'lib24')]],
  ['smoke 写作/翻译评分 rubric（P2-1b）', ['scripts/smoke-rubric.mjs', path.join(work, 'lib25')]],
  ['smoke 数学独立校验（P2-2）', ['scripts/smoke-math-check.mjs', path.join(work, 'lib26')]],
  ['smoke 计算机版本敏感知识（P2-3）', ['scripts/smoke-tech-binding.mjs', path.join(work, 'lib27')]],
  ['smoke C 语言代码题环境/用例（P2-4）', ['scripts/smoke-c-code.mjs', path.join(work, 'lib28')]],
  ['smoke 互动练习/续学（P2-5）', ['scripts/smoke-practice.mjs', path.join(work, 'lib29')]],
  ['smoke 上下文查词/词汇回收（P2-6）', ['scripts/smoke-lexicon.mjs', path.join(work, 'lib30')]],
  ['smoke 题目/试卷导入导出（P3-2）', ['scripts/smoke-transfer.mjs', path.join(work, 'lib31')]],
  ['smoke 事件命名与指标（P3-4）', ['scripts/smoke-metrics.mjs', path.join(work, 'lib32')]],
  ['smoke 隐私/离线模式（P3-5）', ['scripts/smoke-privacy.mjs', path.join(work, 'lib33')]],
  ['smoke 蓝图算术/来源校验（R2-04）', ['scripts/smoke-blueprint.mjs']],
  ['工具 schema 合法（JSON Schema）', ['scripts/check-schema.mjs']],
  ['client.js 可解析（node --check）', ['scripts/check-client.mjs']],
  ['client.js 与 client-src 一致（P3-1）', ['scripts/check-client-build.mjs']],
  ['蓝图配置合法（年份/考纲/来源）', ['scripts/check-blueprints.mjs']],
  ['隐私静态审查（P3-5）', ['scripts/privacy-check.mjs']],
  ['smoke 全局搜索聚合（1B）', ['scripts/smoke-search.mjs', path.join(work, 'lib40')]],
  ['smoke 今天聚合（Phase 2）', ['scripts/smoke-today.mjs', path.join(work, 'lib41')]],
  ['smoke 今天稍后/跳过（Phase 2）', ['scripts/smoke-today-feedback.mjs', path.join(work, 'lib42')]],
  ['smoke 导入中心（Phase 3）', ['scripts/smoke-import-center.mjs', path.join(work, 'lib43')]],
  ['smoke 复测/补救闭环（Phase 3）', ['scripts/smoke-phase3-loop.mjs', path.join(work, 'lib44')]],
  ['smoke 资料→练习（Phase 3）', ['scripts/smoke-resource-practice.mjs', path.join(work, 'lib45')]],
  ['smoke 批量操作（Phase 4）', ['scripts/smoke-batch.mjs', path.join(work, 'lib46')]],
  ['smoke 专注模式（Phase 4）', ['scripts/smoke-focus.mjs', path.join(work, 'lib47')]],
  ['smoke 批量撤销/操作记录（UX13/UX18）', ['scripts/smoke-undo.mjs', path.join(work, 'lib48')]],
  ['smoke 统一收件箱（P1）', ['scripts/smoke-inbox.mjs', path.join(work, 'lib49')]],
  ['smoke 模考严格模式（ROI-5）', ['scripts/smoke-mock.mjs', path.join(work, 'lib50')]],
  ['smoke 练习设置（ROI-5）', ['scripts/smoke-practice-settings.mjs', path.join(work, 'lib51')]],
  ['smoke 性能/分页裁剪（ROI-6+）', ['scripts/smoke-perf.mjs', path.join(work, 'lib52')]],
  ['smoke 学习驾驶舱（Step 3）', ['scripts/smoke-dashboard.mjs']],
]
// selftest 会通过 HTTP 调用真实运行中的宿主并在真实 home 建临时档案；默认跳过，显式授权才跑
if (process.env.DSH_STUDY_LIVE_SELFTEST === '1') {
  cases.push(['selftest HTTP 端到端（显式授权）', ['scripts/selftest.mjs']])
}

const results = []
for (const [label, args] of cases) {
  const needsImage = args.includes(image) && image === ''
  if (needsImage) {
    results.push({ label, ok: null, note: '跳过：未设置 TEST_IMAGE' })
    continue
  }
  // 每个用例独立的 DSH_HOME：共用一个 home 会让索引互相污染（去重命中别的库的文件）
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    env: { ...process.env, DSH_HOME: path.join(work, 'home-' + results.length) },
    encoding: 'utf8',
    timeout: 120000,
  })
  const ok = result.status === 0
  results.push({ label, ok, code: result.status, tail: ok ? '' : (result.stderr || result.stdout || '').split('\n').slice(-3).join(' | ') })
}

fs.rmSync(work, { recursive: true, force: true })
const failed = results.filter(item => item.ok === false)
console.log(JSON.stringify({ results, failed: failed.length }, null, 2))
process.exit(failed.length === 0 ? 0 : 1)
