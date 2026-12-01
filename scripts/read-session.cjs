const fs = require('node:fs')
const zlib = require('node:zlib')
const buf = fs.readFileSync(process.argv[2])
const parts = []
let start = 0
for (let i = 0; i + 4 <= buf.length; i++) {
  if (buf[i] === 0x28 && buf[i + 1] === 0xb5 && buf[i + 2] === 0x2f && buf[i + 3] === 0xfd && i > start) {
    parts.push(buf.subarray(start, i))
    start = i
  }
}
parts.push(buf.subarray(start))
const out = []
for (const part of parts) {
  try { out.push(zlib.zstdDecompressSync(part)) } catch (e) { /* skip bad frame */ }
}
const text = Buffer.concat(out).toString('utf8')
const lines = text.split('\n').filter((l) => l.trim() !== '')
const has = (l) => l.includes('\u8bcd\u5305') || l.includes('deck')
const hits = lines.filter(has)
console.log('events=' + lines.length + ' hits=' + hits.length)
for (const line of hits.slice(-10)) {
  try {
    const ev = JSON.parse(line)
    const body = JSON.stringify(ev)
    console.log(body.slice(0, 900))
  } catch {
    console.log(line.slice(0, 500))
  }
}