import { buildDictationDocx } from '../lib/docx.js'
import fs from 'node:fs'
const words = [
  { word: 'abandon', meaning: '放弃；抛弃' },
  { word: 'bias', meaning: '偏见' },
  { word: 'casual', meaning: '随意的' },
]
const buffer = buildDictationDocx({ title: '英语听写纸 · 测试', subtitle: '2026-11-30', words })
fs.writeFileSync(process.argv[2], buffer)
console.log(JSON.stringify({ bytes: buffer.length }))
