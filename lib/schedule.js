/**
 * 复习排程（从 service.js 拆出的纯领域模块）：
 * - 单词 1/3/7/15/30 天阶段
 * - FSRS 简化版（stability / difficulty / lapses）
 * - 每日词包配置
 * - 日期分组标签
 */
import { dayParts } from './library.js'

export const WORD_STAGES = [1, 3, 7, 15, 30]

/** FSRS 简化版：只保留 stability / difficulty / lapses 三个状态，够用且可解释。 */
export const REVIEW_GRADES = { again: 0, hard: 1, good: 2, easy: 3 }

export function scheduleReview (review, gradeName) {
  const grade = REVIEW_GRADES[gradeName] ?? REVIEW_GRADES.good
  const stability = Number(review && review.stability) > 0 ? Number(review.stability) : 1
  const difficulty = Number(review && review.difficulty) > 0 ? Number(review.difficulty) : 5
  const lapses = Number(review && review.lapses) >= 0 ? Number(review.lapses) : 0
  let nextStability = stability
  let nextDifficulty = difficulty
  let nextLapses = lapses
  if (grade === REVIEW_GRADES.again) {
    nextStability = Math.max(1, stability * 0.4)
    nextDifficulty = Math.min(10, difficulty + 1)
    nextLapses = lapses + 1
  } else if (grade === REVIEW_GRADES.hard) {
    nextStability = Math.min(180, stability * 1.2)
    nextDifficulty = Math.min(10, difficulty + 0.3)
  } else if (grade === REVIEW_GRADES.easy) {
    nextStability = Math.min(180, stability * 3)
    nextDifficulty = Math.max(1, difficulty - 0.4)
  } else {
    nextStability = Math.min(180, stability * Math.max(1.6, 2.5 - difficulty * 0.15))
    nextDifficulty = Math.max(1, difficulty - 0.2)
  }
  const interval = Math.max(1, Math.round(nextStability))
  return {
    stability: Number(nextStability.toFixed(2)),
    difficulty: Number(nextDifficulty.toFixed(2)),
    lapses: nextLapses,
    interval,
    nextAt: dayParts(new Date(Date.now() + interval * 86400000)).yyyymmdd,
  }
}

/** 分组标签：11.30 这种「月.日」格式，用于单词按天分组。 */
export function mmddOf (value) {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return String(date.getMonth() + 1).padStart(2, '0') + '.' + String(date.getDate()).padStart(2, '0')
}

export function wordConfig (settings) {
  const words = settings && settings.words ? settings.words : {}
  return {
    dailyLimit: Math.max(1, Math.min(Number(words.dailyLimit) || 20, 200)),
    intervalSec: Math.max(2, Math.min(Number(words.intervalSec) || 4, 15)),
    deck: words.deck && typeof words.deck === 'object' ? words.deck : null,
  }
}
