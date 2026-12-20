import { cover } from './covers.js'
import { mosaic, smallWall } from './layout.js'

const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const ease = 'cubic-bezier(.2,.8,.17,1)'
const position = (node, x, y, width, height) => {
  node.style.left = `${x}px`
  node.style.top = `${y}px`
  node.style.width = `${Math.max(1, width - 3)}px`
  node.style.height = `${Math.max(1, height - 3)}px`
}

function tile(album, index) {
  const button = document.createElement('button')
  button.className = 'tile'
  button.tabIndex = -1
  button.dataset.index = index
  button.title = `${album.title} - ${album.artist}`
  const number = document.createElement('small')
  number.textContent = String(index + 1).padStart(2, '0')
  const text = document.createElement('span')
  const name = document.createElement('strong')
  name.textContent = album.title
  const artist = document.createElement('span')
  artist.textContent = album.artist
  text.append(name, artist)
  button.append(cover(album), number, text)
  return button
}

export class Wall {
  plane = document.getElementById('plane')
  focus = document.getElementById('focus')
  scene = document.getElementById('scene')
  ambient = document.getElementById('ambient')
  camera = { x: 0, y: 0 }
  blocks = new Map()
  albums = []
  selected = -1

  constructor(onChange, play) {
    this.onChange = onChange
    this.play = play
    this.bindPan()
    new ResizeObserver(() => this.resize()).observe(this.scene)
  }

  setAmbient(album) {
    if (!this.ambient || !album) return
    this.ambient.replaceChildren(cover(album, true))
  }

  load(albums, index) {
    this.albums = albums
    this.grid = albums.length >= 15 ? mosaic(albums.length) : null
    this.selected = index
    this.focus.hidden = !albums.length
    this.resize()
    if (albums.length) {
      this.scene.classList.remove('browsing')
      document.getElementById('art').replaceChildren(cover(albums[index], true))
      this.setAmbient(albums[index])
      this.onChange()
    }
  }

  resize() {
    cancelAnimationFrame(this.frame)
    const { clientWidth: width, clientHeight: height } = this.scene
    this.width = width
    this.height = height
    this.side = Math.round(Math.min(width * 0.83, height * 0.78, Math.max(268, height * 0.45, width / 4.5)))
    this.unit = Math.max(48, Math.round(this.side / 4))
    this.blockWidth = this.unit * 6
    this.blockHeight = this.unit * 4
    position(this.focus, (width - this.side) / 2, (height - this.side) / 2, this.side, this.side)
    this.plane.replaceChildren()
    this.blocks.clear()
    this.plane.style.transform = ''
    if (!this.albums.length) return
    if (this.grid && !this.focus.hidden) this.camera = this.grid.locate(this.selected, this.camera)
    this.paint()
  }

  paint() {
    const { side, camera, width, height, blockWidth, blockHeight } = this
    if (!this.grid) {
      this.plane.replaceChildren(...smallWall(this.albums.length, this.selected, width, height, side).map(r => {
        const el = tile(this.albums[r.index], r.index)
        position(el, r.x, r.y, r.w, r.h)
        return el
      }))
      return
    }
    const left = Math.round(width / 2 - (camera.x + 0.5) * blockWidth)
    const top = Math.round(height / 2 - (camera.y + 0.5) * blockHeight)
    this.plane.style.transform = `translate3d(${left}px,${top}px,0)`
    const visible = new Set()
    for (let y = Math.floor(-top / blockHeight); y < (height - top) / blockHeight; y++) {
      for (let x = Math.floor(-left / blockWidth); x < (width - left) / blockWidth; x++) {
        const key = `${x},${y}`
        visible.add(key)
        if (this.blocks.has(key)) continue
        const block = document.createElement('div')
        block.className = 'block'
        block.style.transform = `translate(${x * blockWidth}px,${y * blockHeight}px)`
        for (const cell of this.grid.cells(x, y)) {
          const el = tile(this.albums[cell.index], cell.index)
          el.dataset.block = key
          position(el, cell.x * blockWidth, cell.y * blockHeight, cell.w * blockWidth, cell.h * blockHeight)
          block.append(el)
        }
        this.plane.append(block)
        this.blocks.set(key, block)
      }
    }
    for (const [key, block] of this.blocks) {
      if (visible.has(key)) continue
      block.remove()
      this.blocks.delete(key)
    }
  }

  select(index, source) {
    if (!this.albums[index]) return
    cancelAnimationFrame(this.frame)
    const origin = source || this.plane.querySelector(`[data-index="${index}"]`)
    const rect = origin?.getBoundingClientRect()
    const before = this.camera
    this.selected = index
    this.focus.hidden = false
    this.scene.classList.remove('browsing')
    this.focus.getAnimations().forEach(a => a.cancel())
    document.getElementById('art').replaceChildren(cover(this.albums[index], true))
    this.setAmbient(this.albums[index])
    this.onChange()
    const { side, width, height } = this
    const animate = !reduced.matches && !document.body.classList.contains('reduced') && rect &&
      rect.right > 0 && rect.bottom > 0 && rect.left < width && rect.top < height
    if (animate) {
      const dx = rect.left + rect.width / 2 - width / 2
      const dy = rect.top + rect.height / 2 - height / 2
      // Open the crop outward without stretching a portrait or landscape sleeve.
      const edge = Math.max(rect.width, rect.height)
      const insetX = 50 * (1 - rect.width / edge)
      const insetY = 50 * (1 - rect.height / edge)
      const from = `translate(${dx}px, ${dy}px) scale(${edge / (side - 3)})`
      this.focus.animate([
        { transform: from, clipPath: `inset(${insetY}% ${insetX}%)` },
        { transform: 'none', clipPath: 'inset(0% 0%)' }
      ], { duration: 520, easing: ease })
      this.focus.querySelector('.face').animate([
        { opacity: 0, transform: 'translateY(10px)' },
        { opacity: 1, transform: 'translateY(0)' }
      ], { delay: 115, duration: 240, fill: 'backwards', easing: 'ease-out' })
    }
    if (!this.grid) return this.paint()
    const [x, y] = origin?.dataset.block?.split(',').map(Number) ?? []
    const target = x == null ? this.grid.locate(index, before) : { x, y }
    if (!animate) {
      this.camera = target
      return this.paint()
    }
    const start = performance.now()
    const move = now => {
      const t = 1 - (1 - Math.min(1, (now - start) / 520)) ** 4
      this.camera = { x: before.x + (target.x - before.x) * t, y: before.y + (target.y - before.y) * t }
      this.paint()
      if (t < 1) this.frame = requestAnimationFrame(move)
    }
    this.frame = requestAnimationFrame(move)
  }

  pan(dx, dy) {
    cancelAnimationFrame(this.frame)
    if (!this.focus.hidden) {
      this.focus.hidden = true
      this.scene.classList.add('browsing')
      this.onChange()
    }
    this.camera.x += dx / this.blockWidth
    this.camera.y += dy / this.blockHeight
    this.paint()
  }

  bindPan() {
    let drag
    let last
    this.scene.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button || e.target.closest('.bottom')) return
      const tile = e.target.closest('.tile')
      drag = { x: e.clientX, y: e.clientY, tile, moved: false, id: e.pointerId }
      this.scene.setPointerCapture(e.pointerId)
    })
    this.scene.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return
      const dx = drag.x - e.clientX
      const dy = drag.y - e.clientY
      if (!drag.moved && Math.hypot(dx, dy) < 6) return
      drag.moved = true
      if (!this.grid) return
      this.pan(dx, dy)
      drag.x = e.clientX
      drag.y = e.clientY
    })
    this.scene.addEventListener('lostpointercapture', () => { drag = null })
    this.scene.addEventListener('pointerup', e => {
      if (!drag || e.pointerId !== drag.id || !this.albums.length) return
      const { tile, moved, x, y } = drag
      drag = null
      if (moved) {
        if (!this.grid && Math.hypot(x - e.clientX, y - e.clientY) > 40) {
          this.step(x - e.clientX + y - e.clientY > 0 ? 1 : -1)
        }
        last = null
        return
      }
      // Compare screen positions: the first click starts moving the target immediately.
      if (last && e.timeStamp - last.at < 380 && Math.hypot(last.x - x, last.y - y) < 12) {
        last = null
        this.play()
      } else {
        last = { at: e.timeStamp, x, y }
        if (tile) this.select(Number(tile.dataset.index), tile)
      }
    })
    this.scene.addEventListener('wheel', e => {
      if (!this.grid || e.ctrlKey) return
      e.preventDefault()
      const step = e.deltaMode === 1 ? 22 : 1
      this.pan(e.deltaX * step, e.deltaY * step)
    }, { passive: false })
  }

  step(direction) {
    const n = this.albums.length
    if (n) this.select((this.selected + direction + n) % n)
  }
}
