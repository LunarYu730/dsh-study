import os from 'node:os'
import path from 'node:path'

/** $DSH_HOME，默认 ~/.dsh。 */
export function dshHome () {
  const env = process.env.DSH_HOME
  if (typeof env === 'string' && env.trim() !== '') return env
  return path.join(os.homedir(), '.dsh')
}

/** 插件自己的索引根：$DSH_HOME/dsh-study。 */
export function studyHome () {
  return path.join(dshHome(), 'dsh-study')
}

export function configFile () {
  return path.join(studyHome(), 'config.json')
}

export function profileRoot () {
  return path.join(studyHome(), 'profiles')
}

export function profileDir (profileId) {
  return path.join(profileRoot(), profileId)
}

/** 附件库内容寻址根：$DSH_HOME/attachments/v1/objects。 */
export function attachmentsRoot () {
  return path.join(dshHome(), 'attachments', 'v1', 'objects')
}

/** attachmentId 就是 sha256，落盘路径是 objects/<前两位>/<id>。 */
export function attachmentPath (id) {
  const value = String(id)
  return path.join(attachmentsRoot(), value.slice(0, 2), value)
}
