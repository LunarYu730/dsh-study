/**
 * 档案数据文件路径（从 service.js 拆出的领域模块）。
 * 只负责「哪个档案的哪份 JSONL/JSON」，不碰业务逻辑。
 */
import path from 'node:path'
import { profileDir } from './paths.js'

export function mistakesFile (profileId) { return path.join(profileDir(profileId), 'mistakes.jsonl') }
export function stateFile (profileId) { return path.join(profileDir(profileId), 'state.json') }
export function plansFileOf (profileId) { return path.join(profileDir(profileId), 'plans.json') }
export function assessmentFileOf (profileId) { return path.join(profileDir(profileId), 'assessments.jsonl') }
export function paperFileOf (profileId) { return path.join(profileDir(profileId), 'papers.jsonl') }
export function mocksFileOf (profileId) { return path.join(profileDir(profileId), 'mocks.jsonl') }
export function practiceFileOf (profileId) { return path.join(profileDir(profileId), 'practice.jsonl') }
export function wordsFileOf (profileId) { return path.join(profileDir(profileId), 'words.jsonl') }
export function lexiconFileOf (profileId) { return path.join(profileDir(profileId), 'lexicon.jsonl') }
export function wordbankFileOf (profileId) { return path.join(profileDir(profileId), 'wordbank.jsonl') }
export function resourcesFileOf (profileId) { return path.join(profileDir(profileId), 'resources.jsonl') }
export function cardsFileOf (profileId) { return path.join(profileDir(profileId), 'cards.jsonl') }
export function feedFeedbackFileOf (profileId) { return path.join(profileDir(profileId), 'feed_feedback.jsonl') }
export function sprintFileOf (profileId) { return path.join(profileDir(profileId), 'sprint_sessions.jsonl') }
export function questionsFileOf (profileId) { return path.join(profileDir(profileId), 'questions.jsonl') }
export function questionHistoryFileOf (profileId) { return path.join(profileDir(profileId), 'question_history.jsonl') }
export function passagesFileOf (profileId) { return path.join(profileDir(profileId), 'passages.jsonl') }
export function eventsFileOf (profileId) { return path.join(profileDir(profileId), 'events.jsonl') }
export function operationsFileOf (profileId) { return path.join(profileDir(profileId), 'operations.jsonl') }
