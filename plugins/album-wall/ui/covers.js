// A locally printed sleeve for albums without a cached cover. No network lookups.
const palettes = [
  ['#243048', '#df836b', '#edc397'], ['#121c29', '#367782', '#d1eee3'],
  ['#343031', '#b34232', '#e7dcc8'], ['#102745', '#48599b', '#edb1c0'],
  ['#393126', '#c89949', '#f5e7ba'], ['#182e35', '#437e6a', '#e5d3a0'],
  ['#3f2038', '#b95973', '#ffcc94'], ['#1c2230', '#6a7487', '#dddcdc']
]

function printSleeve(album) {
  let seed = 1
  for (const c of album.id) seed = (seed * 31 + c.charCodeAt(0)) >>> 0
  const [dark, mid, light] = palettes[seed % palettes.length]
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 480
  const pen = canvas.getContext('2d')
  const field = pen.createLinearGradient(0, 0, 320, 480)
  field.addColorStop(0, light)
  field.addColorStop(0.65, mid)
  field.addColorStop(1, dark)
  pen.fillStyle = field
  pen.fillRect(0, 0, 480, 480)
  pen.translate(240, 240)
  pen.rotate(seed % 11 - 5)
  pen.translate((seed % 9 - 4) * 22, 0)
  pen.fillStyle = dark
  pen.beginPath()
  pen.arc(0, 0, 203, 0, 2 * Math.PI)
  pen.fill()
  pen.strokeStyle = mid
  pen.lineWidth = 1.6
  for (let r = 68; r < 200; r += 4) {
    pen.beginPath()
    pen.arc(0, 0, r, (r % 19) * 0.03, 5.1 + 0.6 * Math.sin(r / 50))
    pen.stroke()
  }
  pen.fillStyle = light
  pen.beginPath()
  pen.arc(0, 0, 60, 0, 2 * Math.PI)
  pen.arc(0, 0, 8, 0, 2 * Math.PI)
  pen.fill('evenodd')
  return { url: canvas.toDataURL('image/webp', 0.84), accent: light }
}

function accent(image) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 12
  const pen = canvas.getContext('2d')
  pen.drawImage(image, 0, 0, 12, 12)
  const data = pen.getImageData(0, 0, 12, 12).data
  let best = 0
  let color = '#e0ded7'
  for (let i = 0; i < data.length; i += 4) {
    const rgb = [data[i], data[i + 1], data[i + 2]]
    const peak = Math.max(...rgb)
    const score = (peak - Math.min(...rgb)) * peak
    if (score > best) {
      best = score
      color = `rgb(${rgb.map(c => Math.round(90 + 165 * c / peak)).join(' ')})`
    }
  }
  return color
}

const sleeves = new Map()
export function cover(album, focused = false) {
  const img = new Image()
  img.alt = ''
  img.draggable = false
  img.decoding = 'async'
  if (focused) img.fetchPriority = 'high'
  const fallback = () => {
    img.onerror = null
    img.onload = null
    if (!sleeves.has(album.id)) {
      if (sleeves.size >= 160) sleeves.delete(sleeves.keys().next().value)
      sleeves.set(album.id, printSleeve(album))
    }
    const sleeve = sleeves.get(album.id)
    img.src = sleeve.url
    if (focused && document.body.dataset.accentMode !== 'custom') document.body.style.setProperty('--accent', sleeve.accent)
  }
  if (album.coverUrl) {
    img.onerror = fallback
    if (focused) img.onload = () => {
      if (!img.isConnected) return
      // Some Electron cover:// origins are image-only, so sampling is optional.
      try {
        if (document.body.dataset.accentMode !== 'custom') document.body.style.setProperty('--accent', accent(img))
      } catch (error) {
        if (error.name !== 'SecurityError') throw error
      }
    }
    img.src = album.coverUrl
  } else fallback()
  return img
}
