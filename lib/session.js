/**
 * 把一条记录「导入到 DSH 会话」：新建一个真实会话，塞入一条 user 消息作为起点。
 * API 来自宿主：ctx.agents.create({ meta:{cwd}, agentOptions }) → handle.agent.followup(message)，
 * 与 @xueray/dsh-web-bridge 的导入路径一致（消息体是 {id, role, content:[{type:'text'}], source}）。
 */
import { randomUUID } from 'node:crypto'
import { readFile, writeFile, rename } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

function textMessage (text) {
  return {
    id: randomUUID(),
    role: 'user',
    content: text ? [{ type: 'text', text }] : [],
    source: { kind: 'user' },
  }
}


function normalizePath (value) {
  return String(value || '').replace(/\\/g, '/').toLowerCase().replace(/\/+$/, '')
}

/** 在已注册的工作区里找「包含给定路径」的那个（最长匹配）。 */
function pickWorkspacePath (ctx, preferredPaths) {
  try {
    const registry = (() => { try { return ctx.get ? ctx.get('workspaceRegistry', false) : undefined } catch { return undefined } })()
    if (!registry || typeof registry.list !== 'function') return undefined
    const list = registry.list() || []
    for (const preferred of preferredPaths || []) {
      const target = normalizePath(preferred)
      if (!target) continue
      const matches = list
        .filter(item => item && typeof item.path === 'string' && item.path !== '')
        .filter(item => target === normalizePath(item.path) || target.startsWith(normalizePath(item.path) + '/'))
        .sort((left, right) => normalizePath(right.path).length - normalizePath(left.path).length)
      if (matches.length > 0) return matches[0].path
    }
  } catch { /* 忽略 */ }
  return undefined
}

/**
 * 新建的会话不会被自动挂到工作区（workspace.json 的 sessionIds），
 * 于是 GUI 左侧把它归到「未分组」。这里把新会话 id 追加到 cwd 所在工作区。
 */
async function registerSessionInWorkspace (workdir, sessionId, logger) {
  if (!workdir || !sessionId) return
  try {
    const file = join(homedir(), '.dsh', 'storages', 'workspace.json')
    const data = JSON.parse(await readFile(file, 'utf8'))
    const table = data && data.tables && data.tables.workspaces
    if (!table || typeof table !== 'object') return
    const target = normalizePath(workdir)
    let best
    for (const [id, entry] of Object.entries(table)) {
      if (!entry || typeof entry.path !== 'string' || entry.path === '') continue
      const normalized = normalizePath(entry.path)
      if (target === normalized || target.startsWith(normalized + '/')) {
        if (!best || normalized.length > normalizePath(best.entry.path).length) best = { id, entry }
      }
    }
    if (!best) return
    const ids = Array.isArray(best.entry.sessionIds) ? best.entry.sessionIds : []
    if (ids.includes(sessionId)) return
    ids.push(sessionId)
    best.entry.sessionIds = ids
    best.entry.updatedAt = new Date().toISOString()
    const temp = file + '.dsh-study.tmp'
    await writeFile(temp, JSON.stringify(data, null, 2), 'utf8')
    await rename(temp, file)
  } catch (error) {
    logger.warn?.('[dsh-study] 未能把会话挂到工作区: ' + (error instanceof Error ? error.message : String(error)))
  }
}

export function createSessionImporter ({ ctx, logger = console }) {
  return async function importToSession ({ prompt, title, cwd, preferredPaths }) {
    const agents = (() => {
      try { return ctx.get?.('agents', false) ?? ctx.agents } catch { return undefined }
    })()
    if (!agents || typeof agents.create !== 'function') {
      throw new Error('宿主没有可用的 agents 服务，无法新建会话')
    }
    let selection
    try {
      const model = ctx.get?.('agentDefaultModel', false)
      if (model && typeof model.currentSelection === 'function') selection = model.currentSelection()
    } catch {
      selection = undefined
    }
    let workdir = typeof cwd === 'string' && cwd !== '' ? cwd : undefined
    // 关键：没有 cwd 的会话会落到 _no-cwd，任何工作区的列表里都看不到。
    // 依次尝试：workingDirectory.defaultDirectory → current() → 宿主里任一已开工作区。
    // 优先落在「包含学习库根」的那个工作区，这样用户在自己当前工作区的会话列表里就能看到
    if (!workdir) workdir = pickWorkspacePath(ctx, preferredPaths)
    if (!workdir) {
      const directory = (() => {
        try { return ctx.get ? ctx.get('workingDirectory', false) : undefined } catch { return undefined }
      })()
      if (directory) {
        if (typeof directory.defaultDirectory === 'string' && directory.defaultDirectory !== '') workdir = directory.defaultDirectory
        else if (typeof directory.current === 'function') {
          try {
            const value = directory.current()
            if (typeof value === 'string' && value !== '') workdir = value
          } catch { /* 忽略 */ }
        }
      }
    }
    if (!workdir) {
      // 兜底：借一个真实存在的会话目录，至少保证会话能被列出来
      try {
        const sessions = ctx.get ? ctx.get('sessions', false) : undefined
        const list = sessions && typeof sessions.list === 'function' ? sessions.list() : []
        const first = Array.isArray(list) ? list.find(item => typeof item.cwd === 'string' && item.cwd !== '') : undefined
        if (first) workdir = first.cwd
      } catch { workdir = undefined }
    }
    const meta = {}
    if (workdir) meta.cwd = workdir

    // 宿主按 session-N 自动编号，遇到已存在的编号会直接报 already exists（不会自动跳号）。
    // 每次失败编号会 +1，所以重试几次就能跳过已被占用的编号。
    let handle
    let lastError
    for (let attempt = 0; attempt < 8; attempt += 1) {
      try {
        handle = await agents.create({ meta, ...(selection ? { agentOptions: selection } : {}) })
        break
      } catch (error) {
        lastError = error
        const message = error instanceof Error ? error.message : String(error)
        if (!/already exists/.test(message)) throw error
      }
    }
    if (!handle) throw lastError instanceof Error ? lastError : new Error(String(lastError))
    const agent = handle && handle.agent
    if (!agent) throw new Error('宿主没有返回可用的会话句柄')
    if (title && agent.session && typeof agent.session.append === 'function') {
      try { agent.session.append('session/title', { title, messageSeqs: [], source: { kind: 'user' } }) } catch { /* 标题只是锦上添花 */ }
    }
    agent.followup(textMessage(prompt))
    if (workdir) await registerSessionInWorkspace(workdir, agent.id, logger)
    logger.info?.('[dsh-study] imported into session ' + agent.id)
    return { sessionId: agent.id }
  }
}
