import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { configFile, profileDir, studyHome } from './paths.js'
import { writeJson } from './store.js'

/** 内置模板：只给骨架，向导里全部可改（SPEC §2.2）。 */
export const TEMPLATES = {
  'zhuan-sheng-ben-anhui-cs': {
    id: 'zhuan-sheng-ben-anhui-cs',
    label: '2027 安徽专升本 · 计算机',
    exam: { type: '专升本', region: '安徽', date: '2027-04-17', publicLine: 80 },
    subjects: [
      { key: 'math', name: '高等数学', dir: '高数', full: 150, target: 85, floor: 70 },
      { key: 'english', name: '英语', dir: '英语', full: 150, target: 105, floor: 90 },
      { key: 'cs', name: '计算机专业基础', dir: '计算机基础', full: 150, target: 130, floor: 115 },
      { key: 'c', name: 'C 语言', dir: 'C语言', full: 150, target: 130, floor: 115 },
    ],
  },
  'kaoyan-generic': {
    id: 'kaoyan-generic',
    label: '考研通用（政治/英语一/数学一/专业课）',
    exam: { type: '考研', region: '', date: '', publicLine: null },
    subjects: [
      { key: 'politics', name: '政治', dir: '政治', full: 100, target: 65, floor: 55 },
      { key: 'english', name: '英语一', dir: '英语', full: 100, target: 65, floor: 50 },
      { key: 'math', name: '数学一', dir: '数学', full: 150, target: 100, floor: 75 },
      { key: 'major', name: '专业课', dir: '专业课', full: 150, target: 110, floor: 85 },
    ],
  },
  cet4: {
    id: 'cet4',
    label: '大学英语四级',
    exam: { type: '四六级', region: '', date: '', publicLine: 425 },
    subjects: [
      { key: 'listening', name: '听力', dir: '听力', full: 248.5, target: 170, floor: 140 },
      { key: 'reading', name: '阅读', dir: '阅读', full: 248.5, target: 180, floor: 150 },
      { key: 'writing', name: '写作', dir: '写作', full: 106.5, target: 80, floor: 65 },
      { key: 'translation', name: '翻译', dir: '翻译', full: 106.5, target: 80, floor: 65 },
    ],
  },
  'final-exam': {
    id: 'final-exam',
    label: '期末通用（三门）',
    exam: { type: '期末', region: '', date: '', publicLine: 60 },
    subjects: [
      { key: 's1', name: '课程一', dir: '课程一', full: 100, target: 80, floor: 60 },
      { key: 's2', name: '课程二', dir: '课程二', full: 100, target: 80, floor: 60 },
      { key: 's3', name: '课程三', dir: '课程三', full: 100, target: 80, floor: 60 },
    ],
  },
}

/** 作者默认库根（SPEC 附录 A-3）。新档案由用户另选。 */
// 库根默认落在当前用户的桌面，避免把某个人的绝对路径写进仓库
export const DEFAULT_LIBRARY_ROOT = os.homedir().split(path.sep).join('/') + '/Desktop/错题集'

/** 作者档案模板 zhuan-sheng-ben-anhui-cs（SPEC §2.3，只是默认值，不写死规则）。 */
export const AUTHOR_PROFILE = {
  id: 'author',
  name: '2027 安徽专升本 · 计算机科学与技术',
  template: 'zhuan-sheng-ben-anhui-cs',
  exam: {
    type: '专升本',
    region: '安徽',
    date: '2027-04-17',
    dateNote: '预计，以省考试院公告为准',
    publicLine: 80,
  },
  subjects: [
    { key: 'math', name: '高等数学', dir: '高数', full: 150, target: 85, floor: 70 },
    { key: 'english', name: '英语', dir: '英语', full: 150, target: 105, floor: 90 },
    { key: 'cs', name: '计算机专业基础', dir: '计算机基础', full: 150, target: 130, floor: 115 },
    { key: 'c', name: 'C 语言', dir: 'C语言', full: 150, target: 130, floor: 115 },
  ],
  phases: [
    { id: 0, name: '转轨', start: '2026-11-23', end: '2026-12-20' },
    { id: 1, name: '基础', start: '2026-12-21', end: '2027-01-17' },
    { id: 2, name: '强化', start: '2027-01-18', end: '2027-02-28' },
    { id: 3, name: '真题', start: '2027-03-01', end: '2027-03-28' },
    { id: 4, name: '冲刺', start: '2027-03-29', end: '2027-04-16' },
  ],
  gates: [
    { phase: 1, metric: 'math.calc.correctRate', op: '>=', value: 0.70, label: '高数计算题正确率 ≥70%' },
    { phase: 2, metric: 'subject.attainment', op: '>=', value: 0.85, label: '四科达成率 ≥85%' },
    { phase: 3, metric: 'mock.avg', op: '>=', value: 330, label: '两次模考均分 ≥330' },
    { phase: 4, metric: 'mock.floor', op: '>=', value: 390, label: '全真模考 ≥390' },
  ],
  storage: { imageMaxEdge: 1200, jpegQuality: 75, keepOriginalDays: 7, keepOriginal: false },
  words: { dailyLimit: 20, intervalSec: 4, deck: null },
  tasks: { dailyMax: 5 },
}

export const DEFAULT_SETTINGS = {
  version: 1,
  activeProfile: AUTHOR_PROFILE.id,
  libraryRoot: DEFAULT_LIBRARY_ROOT,
  locale: 'zh',
}

export async function loadSettings () {
  let stored = {}
  try {
    stored = JSON.parse(await fs.readFile(configFile(), 'utf8'))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  return { ...DEFAULT_SETTINGS, ...(stored && typeof stored === 'object' ? stored : {}) }
}

export async function saveSettings (next) {
  const merged = { ...DEFAULT_SETTINGS, ...next }
  await writeJson(configFile(), merged)
  return merged
}

/** 读档案；不存在则用模板建一份，返回 { profile, created }。 */
export async function loadProfile (profileId) {
  const file = path.join(profileDir(profileId), 'profile.json')
  try {
    const stored = JSON.parse(await fs.readFile(file, 'utf8'))
    // 模板新增的顶层键（如 gates/phases）要能补进已存在的老档案
    const merged = profileId === AUTHOR_PROFILE.id
      ? { ...AUTHOR_PROFILE, ...stored }
      : stored
    return { profile: merged, created: false }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const template = profileId === AUTHOR_PROFILE.id
    ? AUTHOR_PROFILE
    : { ...AUTHOR_PROFILE, id: profileId, name: profileId, template: 'blank' }
  await writeJson(file, template)
  return { profile: template, created: true }
}

export async function ensureStudyHome () {
  await fs.mkdir(studyHome(), { recursive: true })
}
