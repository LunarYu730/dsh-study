/**
 * 进程内单写队列：同一个 key 上的写入串行化。
 * 背景：所有索引都是「读整表 → 改 → 整表写回」，两个写入交错就会互相覆盖。
 * 页面与工具都走同一个宿主进程，所以一把进程内锁就够；跨进程场景由原子写（temp+rename）兜底。
 */
const chains = new Map()

export function withLock (key, task) {
  const previous = chains.get(key) ?? Promise.resolve()
  const run = previous.then(() => task())
  // 链上失败不能阻断后续写入
  chains.set(key, run.then(() => undefined, () => undefined))
  return run
}
