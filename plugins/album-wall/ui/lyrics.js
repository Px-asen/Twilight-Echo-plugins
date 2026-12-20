// Times are seconds throughout, including enhanced LRC word timestamps.
const seconds = (m, s, offset) => (Number(m) * 60000 + Math.round(Number(s) * 1000) - offset) / 1000
function parse(text) {
  const offset = Number(text.match(/\[offset:([+-]?\d+)\]/i)?.[1] || 0)
  const rows = []
  for (const line of text.split(/\r?\n/)) {
    const tags = [...line.matchAll(/\[(\d+):(\d{1,2}(?:\.\d+)?)\]/g)]
    if (!tags.length) continue
    const body = line.slice(tags.at(-1).index + tags.at(-1)[0].length).trim()
    const words = [...body.matchAll(/<(\d+):(\d{1,2}(?:\.\d+)?)>([^<]*)/g)]
      .map(([, m, s, value]) => ({ time: seconds(m, s, offset), value }))
    for (const [, m, s] of tags) {
      rows.push({ time: seconds(m, s, offset), text: body.replace(/<\d+:\d+(?:\.\d+)?>/g, ''), words })
    }
  }
  return rows.sort((a, b) => a.time - b.time)
}

export function lyrics(original, translation) {
  const rows = parse(original || '')
  const translated = parse(translation || '')
  let i = 0
  for (const row of rows) {
    while (i < translated.length && translated[i].time < row.time - 0.15) i++
    if (translated[i] && Math.abs(translated[i].time - row.time) <= 0.15) {
      const line = translated[i++].text
      if (line !== row.text) row.translation = line
    }
  }
  return rows
}

export function currentLine(rows, time) {
  let low = 0
  let high = rows.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (rows[mid].time <= time) low = mid + 1
    else high = mid
  }
  return low - 1
}

export function timedWords(rows, index, time) {
  const row = rows[index]
  if (!row?.text) return 0
  if (row.words.length) return row.words.filter(word => word.time <= time).length
  const next = rows[index + 1]?.time ?? row.time + Math.max(2, row.text.length * 0.12)
  const progress = Math.max(0, Math.min(1, (time - row.time) / Math.max(0.2, next - row.time)))
  return Math.ceil(Array.from(row.text).length * progress)
}

export function displayWords(rows, index) {
  const row = rows[index]
  if (!row?.text) return []
  return row.words.length ? row.words : Array.from(row.text).map(value => ({ value, time: row.time }))
}
