import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { attachmentPath } from './paths.js'

export function sha256 (buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

/** 只认 JPEG / PNG / WEBP；其余按二进制收下并标 pending（SPEC 风险 4）。 */
export function sniffImage (buffer) {
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mediaType: 'image/jpeg' }
  }
  if (buffer.length > 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return { ext: 'png', mediaType: 'image/png' }
  }
  if (buffer.length > 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { ext: 'webp', mediaType: 'image/webp' }
  }
  return { ext: 'bin', mediaType: 'application/octet-stream' }
}

/**
 * 读 JPEG 的 EXIF Orientation（tag 0x0112）。
 * 不重编码，只把方向记进索引，页面上按方向摆正（P1 再做落盘级摆正）。
 */
export function exifOrientation (buffer) {
  try {
    if (!(buffer[0] === 0xff && buffer[1] === 0xd8)) return 1
    let offset = 2
    while (offset + 4 <= buffer.length) {
      if (buffer[offset] !== 0xff) return 1
      const marker = buffer[offset + 1]
      const size = buffer.readUInt16BE(offset + 2)
      if (marker === 0xe1 && offset + 10 <= buffer.length) {
        if (buffer.toString('ascii', offset + 4, offset + 8) === 'Exif') {
          const tiff = offset + 10
          const little = buffer.toString('ascii', tiff, tiff + 2) === 'II'
          const read16 = (at) => (little ? buffer.readUInt16LE(at) : buffer.readUInt16BE(at))
          const read32 = (at) => (little ? buffer.readUInt32LE(at) : buffer.readUInt32BE(at))
          const ifd0 = tiff + read32(tiff + 4)
          const count = read16(ifd0)
          for (let i = 0; i < count; i++) {
            const entry = ifd0 + 2 + i * 12
            if (read16(entry) === 0x0112) return read16(entry + 8) || 1
          }
        }
      }
      if (marker === 0xda) return 1
      offset += 2 + size
    }
    return 1
  } catch {
    return 1
  }
}

/** 来源二选一：附件库 attachmentId，或磁盘绝对路径。 */
export async function readSourceImage (source) {
  if (source && typeof source.attachmentId === 'string' && source.attachmentId.trim() !== '') {
    const id = source.attachmentId.trim()
    const file = attachmentPath(id)
    const buffer = await fs.readFile(file)
    return { buffer, origin: 'attachment', attachmentId: id, sourceFile: file }
  }
  if (source && typeof source.path === 'string' && source.path.trim() !== '') {
    const file = path.resolve(source.path.trim())
    const buffer = await fs.readFile(file)
    return { buffer, origin: 'path', attachmentId: null, sourceFile: file }
  }
  throw new Error('每张图要给 attachmentId 或 path')
}

export function dayParts (value) {
  const date = value instanceof Date ? value : new Date(value ?? Date.now())
  const iso = new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString()
  return { yyyymm: iso.slice(0, 7), yyyymmdd: iso.slice(0, 10) }
}

export function toPosix (value) {
  return String(value).split(path.sep).join('/')
}

/** 库内相对路径 -> 绝对路径；越界直接抛错。 */
export function resolveInLibrary (libraryRoot, relPath) {
  const root = path.resolve(libraryRoot)
  const abs = path.resolve(root, String(relPath))
  const rel = path.relative(root, abs)
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('path escapes library root')
  }
  return abs
}

/**
 * 读图片像素尺寸（不依赖任何图像库）：
 * JPEG 走 SOFn 段，PNG 读 IHDR，WEBP 读 VP8X。裁题区要用它把归一化坐标换算成像素。
 */
export function imageSize (buffer) {
  try {
    if (buffer.length > 24 && buffer[0] === 0x89 && buffer[1] === 0x50) {
      return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
    }
    if (buffer.length > 30 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 12, 16) === 'VP8X') {
      return { width: 1 + buffer.readUIntLE(24, 3), height: 1 + buffer.readUIntLE(27, 3) }
    }
    if (buffer[0] === 0xff && buffer[1] === 0xd8) {
      let offset = 2
      while (offset + 9 < buffer.length) {
        if (buffer[offset] !== 0xff) {
          offset += 1
          continue
        }
        const marker = buffer[offset + 1]
        const size = buffer.readUInt16BE(offset + 2)
        const isSOF = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
        if (isSOF) {
          return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) }
        }
        offset += 2 + size
      }
    }
  } catch {
    // 坏文件：交给调用方按 null 处理
  }
  return { width: null, height: null }
}

export function contentTypeOf (file) {
  const ext = path.extname(file).toLowerCase()
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg'
  if (ext === '.png') return 'image/png'
  if (ext === '.webp') return 'image/webp'
  if (ext === '.gif') return 'image/gif'
  return 'application/octet-stream'
}

/** 该科目/月份下已占用的序号，用于 \`yyyy-mm-dd-nnn\` 命名。 */
export async function nextSequence (dir, prefix) {
  let names = []
  try {
    names = await fs.readdir(dir)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return 1
  }
  let max = 0
  for (const name of names) {
    if (!name.startsWith(prefix)) continue
    const match = /-(\d{3,})\.[a-z0-9]+$/i.exec(name)
    if (match) max = Math.max(max, Number(match[1]))
  }
  return max + 1
}
