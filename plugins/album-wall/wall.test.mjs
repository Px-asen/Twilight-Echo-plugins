import test from 'node:test'
import assert from 'node:assert/strict'
import { mosaic, smallWall } from './ui/layout.js'
import { readAlbums, matchAlbum } from './ui/library.js'
import { lyrics, currentLine } from './ui/lyrics.js'

test('every album can be focused from either direction; each block is fully tiled', () => {
  for (const count of [15, 16, 34, 57, 68, 76, 99, 200, 601, 1024]) {
    const grid = mosaic(count)
    let camera = { x: -17.46, y: 9.33 }
    for (let i = count - 1; i >= 0; i--) {
      camera = grid.locate(i, camera)
      const cells = grid.cells(camera.x, camera.y)
      assert.ok(cells.some(c => c.index === i))
      const occupied = Array(grid.cols * grid.rows).fill(0)
      for (const c of cells) {
        assert.ok(c.index >= 0 && c.index < count)
        for (let y = c.y * grid.rows; y < (c.y + c.h) * grid.rows; y++) {
          for (let x = c.x * grid.cols; x < (c.x + c.w) * grid.cols; x++) occupied[y * grid.cols + x]++
        }
      }
      assert.deepEqual(occupied, Array(grid.cols * grid.rows).fill(1))
    }
  }
})

test('small collections do not duplicate a sleeve or cover the player', () => {
  for (let count = 1; count < 15; count++) {
    const selected = Math.floor(count / 2)
    const tiles = smallWall(count, selected, 900, 500, 260)
    assert.equal(tiles.length, count - 1)
    assert.equal(new Set([selected, ...tiles.map(t => t.index)]).size, count)
    for (const t of tiles) {
      assert.ok(t.x + t.w <= 320 || t.x >= 580 || t.y + t.h <= 120 || t.y >= 380)
    }
  }
})

test('read to the end even if the host returns short pages; stale reads stop', async () => {
  const albums = Array.from({ length: 502 }, (_, i) => ({ id: String(i) }))
  const calls = []
  const host = { call(method, { offset }) {
    assert.equal(method, 'library.list')
    calls.push(offset)
    return { albums: albums.slice(offset, offset + 167), total: albums.length }
  } }
  assert.equal((await readAlbums(host, () => true)).at(-1).id, '501')
  assert.deepEqual(calls, [0, 167, 334, 501])
  assert.equal(await readAlbums(host, () => calls.length < 5), undefined)
  await assert.rejects(readAlbums({ call: () => ({ albums: [], total: 1 }) }, () => true), /重新读取/)
})

test('a guest artist and duplicate album names do not displace the playing track', async () => {
  const albums = ['one', 'two'].map(id => ({ id, title: 'Night', artist: 'A' }))
  const track = { id: 'T', album: 'Night', artist: 'Guest' }
  const detail = id => ({ tracks: [{ id: id === 'two' ? 'T' : 'X' }] })
  assert.equal(await matchAlbum(albums, track, detail, () => true), 1)
  assert.equal(await matchAlbum(albums, { ...track, id: 'Y' }, detail, () => true), -1)
  assert.equal(await matchAlbum(albums, track, detail, () => false), -1)
})

test('LRC seeking, repeats, translation and timed words use the same clock', () => {
  const rows = lyrics('[offset:100]\n[00:02.10][00:08.10]风\n[00:03.10]<00:03.10>月<00:04.10>光\n[00:06.10]', '[00:03.08]Moonlight')
  assert.deepEqual(rows.map(r => r.text), ['风', '月光', '', '风'])
  assert.equal(rows[1].translation, 'Moonlight')
  assert.deepEqual(rows[1].words.map(w => w.time), [3, 4])
  assert.deepEqual([0, 7, 3, 2, 99].map(t => currentLine(rows, t)), [-1, 2, 1, 0, 3])
  assert.equal(currentLine(lyrics('no timestamps'), 3), -1)
})
