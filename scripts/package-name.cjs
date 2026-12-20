// The manifest ID is for the host. The archive name is for the person installing it.
const unsafe = /[<>:"/\\|?*\x00-\x1f\x7f]/u

function packageFileName({ name, version }) {
  const title = name.normalize('NFC').trim().replace(new RegExp(unsafe, 'gu'), '_').replace(/^[. ]+|[. ]+$/gu, '')
  if (!title || !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) {
    throw new Error(`Invalid package name or version: ${name} ${version}`)
  }
  const file = `${title}-${version}.tep`
  if (Buffer.byteLength(file) > 255) throw new Error(`Package filename too long: ${file}`)
  return file
}

function localPackageName(source) {
  const match = typeof source === 'string' && /^(?:\.\/)?packages\/([^/?#]+)$/.exec(source)
  if (!match) return null
  try {
    const name = decodeURIComponent(match[1])
    return name.endsWith('.tep') && !unsafe.test(name) && !name.startsWith('.') ? name : null
  } catch { return null }
}

module.exports = { packageFileName, localPackageName }
