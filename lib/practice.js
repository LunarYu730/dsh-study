/**
 * 互动练习的纯逻辑（从 service.js 拆出）：
 * 题目快照/脱敏（作答前不返回答案）、洗牌、答案归一化、选项字母映射、
 * 本地判分（选项/文本/数值等价）、会话摘要与开始提示语。
 * 会话文件读写与事件仍在 service.js。
 */
import { parseMathNumber, sameMathValue } from './question-quality.js'

  export const PRACTICE_KINDS = ['fill', 'reading', 'set']

  export function practiceQuestionShape (row) {
    return {
      id: String(row.id || ''),
      stem: String(row.stem || ''),
      options: Array.isArray(row.options) ? row.options.map(String) : [],
      answer: String(row.answer || ''),
      analysis: String(row.analysis || ''),
      passage: String(row.passage || ''),
      passageId: String(row.passageId || ''),
      kind: String(row.kind || ''),
      point: String(row.point || ''),
    }
  }

  /** 作答前不把答案/解析发给页面或工具。 */
  export function sanitizePracticeQuestion (question) {
    if (!question) return null
    return {
      id: question.id,
      stem: question.stem,
      options: Array.isArray(question.options) ? question.options : [],
      passage: question.passage || '',
      passageId: question.passageId || '',
      kind: question.kind || '',
      point: question.point || '',
    }
  }

  export function practiceShuffle (rows) {
    const next = rows.slice()
    for (let index = next.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(Math.random() * (index + 1))
      const temp = next[index]
      next[index] = next[swap]
      next[swap] = temp
    }
    return next
  }

  export function normalizePracticeAnswer (text) {
    return String(text === undefined || text === null ? '' : text)
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/[。.；;，,、"'“”‘’]/g, '')
  }

  export function optionTextOfLetter (options, letter) {
    const index = String(letter || '').toUpperCase().charCodeAt(0) - 65
    return index >= 0 && index < options.length ? options[index] : null
  }

  /** 本地判分：选项可填字母或选项原文；填空做归一化 + 数值等价。 */
  export function gradePracticeQuestion (question, raw) {
    const given = String(raw === undefined || raw === null ? '' : raw).trim()
    if (given === '') return { correct: false, reason: 'blank' }
    const expected = String(question.answer || '').trim()
    if (expected === '') return { correct: false, reason: 'no-answer' }
    const options = Array.isArray(question.options) ? question.options : []
    if (options.length > 0) {
      const expectedLetter = /^[A-Z]$/i.test(expected) ? expected : ''
      const expectedOption = expectedLetter ? optionTextOfLetter(options, expectedLetter) : expected
      const picked = /^[A-Z]$/i.test(given) ? optionTextOfLetter(options, given) : given
      if (picked !== null && normalizePracticeAnswer(picked) === normalizePracticeAnswer(expectedOption)) {
        return { correct: true, reason: 'option' }
      }
    }
    if (normalizePracticeAnswer(given) === normalizePracticeAnswer(expected)) return { correct: true, reason: 'match' }
    const givenNumber = parseMathNumber(given)
    const expectedNumber = parseMathNumber(expected)
    if (givenNumber !== null && expectedNumber !== null && sameMathValue(givenNumber, expectedNumber)) {
      return { correct: true, reason: 'numeric' }
    }
    return { correct: false, reason: 'mismatch' }
  }

  export function practiceSummary (session) {
    const answers = Array.isArray(session.answers) ? session.answers : []
    const questions = Array.isArray(session.questions) ? session.questions : []
    const correct = answers.filter(item => item.correct).length
    return {
      id: session.id,
      kind: session.kind,
      title: session.title,
      subject: session.subject || '',
      paperId: session.paperId || null,
      index: Number(session.index) || 0,
      total: questions.length,
      answered: answers.length,
      correct,
      accuracy: answers.length > 0 ? Math.round((correct / answers.length) * 100) : null,
      status: session.status,
      createdAt: session.createdAt || null,
      updatedAt: session.updatedAt || null,
      completedAt: session.completedAt || null,
    }
  }

  export function practiceStartLine (session, resumed) {
    const summary = practiceSummary(session)
    return (resumed ? '继续上次练习' : '已开始练习') + '《' + summary.title + '》：第 ' + Math.min(summary.index + 1, summary.total) + ' / ' + summary.total + ' 题'
  }
