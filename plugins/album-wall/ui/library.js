export async function readAlbums(host, isCurrent) {
  const albums = new Map()
  let offset = 0
  while (isCurrent()) {
    const page = await host.call('library.list', { offset, limit: 200 })
    if (!page.albums.length && offset < page.total) throw new Error('曲库已变化，请重新读取专辑。')
    for (const album of page.albums) {
      albums.set(album.id, { ...album, title: album.title || '未知专辑', artist: album.artist || '未知艺术家' })
    }
    offset += page.albums.length
    if (offset >= page.total) return [...albums.values()]
  }
}

// GPUI local player events have the track id and album name but not always the album id.
export async function matchAlbum(albums, track, detail, isCurrent) {
  if (!track) return -1
  const direct = albums.findIndex(a => a.id === track.albumId)
  if (direct >= 0) return direct
  const candidates = albums.filter(a => a.title === (track.album || '未知专辑'))
  candidates.sort((a, b) => Number(b.artist === track.artist) - Number(a.artist === track.artist))
  for (const album of candidates) {
    if (!isCurrent()) break
    const full = await detail(album.id)
    if (full.tracks.some(t => t.id === track.id)) return albums.indexOf(album)
  }
  return -1
}
