// The reference wall is a dense, repeatable brick mosaic rather than a grid of
// equal squares. A fixed tiling keeps the composition stable while the camera
// moves through an arbitrarily large library.
const cols = 6
const rows = 4
const mod = (n, size) => ((n % size) + size) % size

// Every rectangle fills the 6x4 macro block exactly. The wider sleeves are
// deliberately concentrated on the edges so the central focus has breathing
// room, matching the video composition at 1280x720.
const shape = [
  [0, 0, 3, 1], [3, 0, 1, 1], [4, 0, 2, 2],
  [0, 1, 1, 2], [1, 1, 2, 1], [3, 1, 1, 2],
  [1, 2, 2, 2], [4, 2, 2, 1],
  [0, 3, 1, 1], [3, 3, 1, 1], [4, 3, 2, 1]
]

function variant(rect, value) {
  let [x, y, w, h] = rect
  if (value & 1) x = cols - x - w
  if (value & 2) y = rows - y - h
  return [x, y, w, h]
}

export function mosaic(count) {
  const blocks = Math.max(2, Math.ceil(count / shape.length))
  const stride = Math.max(2, Math.ceil(Math.sqrt(blocks)))
  const group = (x, y) => mod(x + y * stride, blocks)

  function cells(x, y) {
    const block = group(x, y)
    const turn = (block * 7 + Math.floor(block / stride)) & 3
    return shape.map((rect, i) => {
      const [u, v, w, h] = variant(rect, turn)
      return {
        index: mod(block * shape.length + i, count),
        x: u / cols,
        y: v / rows,
        w: w / cols,
        h: h / rows
      }
    })
  }

  function locate(index, camera) {
    const target = Math.floor(index / shape.length)
    const delta = mod(target - group(Math.round(camera.x), Math.round(camera.y)), blocks)
    const step = delta > blocks / 2 ? delta - blocks : delta
    const y = Math.round(camera.y) + Math.round(step / stride)
    const x = Math.round(camera.x) + step - Math.round(step / stride) * stride
    return { x, y }
  }

  return { cells, locate, cols, rows }
}

// A small library gets one copy of each sleeve. Subdivide the long edge first.
export function smallWall(count, selected, width, height, side) {
  const x = (width - side) / 2
  const y = (height - side) / 2
  const regions = [
    { x: 0, y: 0, w: x, h: height }, { x: x + side, y: 0, w: x, h: height },
    { x, y: 0, w: side, h: y }, { x, y: y + side, w: side, h: y }
  ].sort((a, b) => b.w * b.h - a.w * a.h).slice(0, count - 1)
  while (regions.length < count - 1) {
    const at = regions.reduce((best, r, i) => r.w * r.h > regions[best].w * regions[best].h ? i : best, 0)
    const r = regions[at]
    if (r.w > r.h) {
      r.w /= 2
      regions.splice(at + 1, 0, { ...r, x: r.x + r.w })
    } else {
      r.h /= 2
      regions.splice(at + 1, 0, { ...r, y: r.y + r.h })
    }
  }
  return regions.map((rect, i) => ({ ...rect, index: i >= selected ? i + 1 : i }))
}
