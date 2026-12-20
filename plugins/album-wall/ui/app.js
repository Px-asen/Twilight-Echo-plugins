import { connectExperience } from './bridge.js'
import { readAlbums, matchAlbum } from './library.js'
import { lyrics, currentLine, timedWords, displayWords } from './lyrics.js'
import { Wall } from './wall.js'
import { cover } from './covers.js'

const $ = id => document.getElementById(id)
const selected = () => wall.albums[wall.selected]
const wall = new Wall(renderFocus, () => run(toggle))
const details = new Map()
const modes = {
  sequential: ['arrow-right-to-line', '顺序播放'], listLoop: ['repeat', '列表循环'],
  repeat: ['repeat-1', '单曲循环'], shuffle: ['shuffle', '随机播放'], heart: ['heart', '心动模式']
}
let host, prefs = {}, player = {}, now = -1, lines = [], line = -1
let revision = 0, trackRevision = 0, scrubbing = false, busy = false, refreshTimer, toastTimer
let fullscreenLyrics = false
let fullLine = -1

function icon(node, name, label) {
  if (node.dataset.icon !== name || !node.firstChild) {
    node.dataset.icon = name
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const use = document.createElementNS(svg.namespaceURI, 'use')
    use.setAttribute('href', `./icons.svg#${name}`)
    svg.setAttribute('aria-hidden', 'true')
    svg.append(use)
    node.replaceChildren(svg)
  }
  if (label) {
    node.title = label
    node.setAttribute('aria-label', label)
  }
}
for (const node of document.querySelectorAll('[data-icon]')) icon(node, node.dataset.icon, node.title)

function toast(message) {
  $('toast').textContent = message
  $('toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { $('toast').hidden = true }, 3500)
}

function run(task) {
  Promise.resolve().then(task).catch(error => toast(error.message))
}

function time(seconds) {
  const n = Math.max(0, Math.floor(seconds || 0))
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`
}

function albumDetail(id) {
  if (!details.has(id)) {
    if (details.size >= 24) details.delete(details.keys().next().value)
    const result = host.call('library.album', { id }).catch(error => {
      if (details.get(id) === result) details.delete(id)
      throw error
    })
    details.set(id, result)
  }
  return details.get(id)
}

function showMessage(title, text) {
  $('notice').textContent = title
  $('detail').textContent = text
  $('message').hidden = false
  $('actions').hidden = false
}

async function refresh() {
  const token = ++revision
  try {
    const albums = await readAlbums(host, () => token === revision)
    if (token !== revision) return
    const previous = albums.findIndex(a => a.id === selected()?.id)
    const following = now === wall.selected && !$('focus').hidden
    details.clear()
    now = -1
    $('toolbar').hidden = $('message').hidden = true
    $('sheet').close()
    wall.load(albums, previous >= 0 ? previous : 0)
    if (!albums.length) {
      $('now').hidden = true
      showMessage('曲库里还没有专辑', '请先在 Twilight Echo 中导入本地音乐。')
      return
    }
    $('toolbar').hidden = false
    run(() => locatePlaying(previous < 0 || following))
  } catch (error) {
    if (token !== revision) return
    if (wall.albums.length) toast(`更新专辑失败：${error.message}`)
    else showMessage('无法读取专辑', error.message)
  }
}

async function locatePlaying(follow) {
  const albums = wall.albums
  const token = trackRevision
  const current = () => albums === wall.albums && token === trackRevision
  const start = wall.selected
  const index = await matchAlbum(albums, player.currentTrack, albumDetail, current)
  if (!current()) return
  now = index
  if (index >= 0 && index !== start && follow && wall.selected === start && !$('focus').hidden) wall.select(index)
  else renderFocus()
}

function updatePlayer(state) {
  if (!state) return
  const changed = player.currentTrack?.id !== state.currentTrack?.id
  const follow = now === wall.selected || !player.currentTrack
  const controlsChanged = player.playing !== state.playing || player.loading !== state.loading || player.playMode !== state.playMode
  player = state
  if (!state.playing) document.body.classList.remove('idle')
  if (changed) {
    const token = ++trackRevision
    now = -1
    lines = []
    scrubbing = false
    run(() => locatePlaying(follow))
    if (state.currentTrack) run(async () => {
      const value = await host.call('player.lyrics')
      if (token !== trackRevision || value?.id !== state.currentTrack.id) return
      lines = lyrics(value.lyrics, value.translatedLyrics)
      renderFocus()
      if (prefs.autoFullLyrics && lines.length) toggleFullscreenLyrics(true)
    })
    for (const row of $('rows').children) {
      if (row.dataset.track) row.setAttribute('aria-current', String(row.dataset.track === state.currentTrack?.id))
    }
  }
  if (changed || controlsChanged) renderFocus()
  else renderClock()
}

function renderFocus() {
  const album = selected()
  if (!album) return
  const active = now === wall.selected
  const track = player.currentTrack
  const playing = active && player.playing
  $('now').hidden = !track || (active && !$('focus').hidden)
  $('now').title = now >= 0 ? '回到正在播放' : player.playing ? '暂停' : '继续播放'
  $('playing').textContent = track?.title || ''
  icon($('badge'), player.playing ? 'audio-lines' : 'pause')
  $('focus').classList.toggle('active', active)
  $('status').textContent = active ? (player.loading ? '载入中' : playing ? '正在播放' : '已暂停') : '专辑'
  $('catalog').textContent = `${String(wall.selected + 1).padStart(2, '0')} · ${album.trackCount} 首`
  $('title').textContent = active ? track.title : album.title
  $('artist').textContent = active ? track.artist || album.artist : [album.artist, album.year].filter(Boolean).join(' · ')
  icon($('play'), playing ? 'pause' : 'play', playing ? '暂停' : active ? '继续播放' : '播放专辑')
  $('play').disabled = busy || (active && player.loading)
  const [symbol, mode] = modes[player.playMode] || modes.sequential
  icon($('mode'), symbol, mode)
  for (const name of ['previous', 'next', 'mode', 'seek', 'captions', 'lyrics-full']) $(name).hidden = !active
  $('captions').disabled = !lines.length
  $('lyrics-full').disabled = !lines.length
  icon($('captions'), prefs.lyrics === false ? 'captions-off' : 'captions', !lines.length ? '暂无同步歌词' : prefs.lyrics === false ? '显示歌词' : '隐藏歌词')
  $('clock').textContent = active ? '' : time(album.totalDuration)
  line = -1
  fullLine = -1
  $('lines').hidden = true
  $('focus').classList.remove('lyrical')
  renderClock()
}

function makeWordSpans(row, at, large = false) {
  const text = document.createElement(large ? 'div' : 'strong')
  text.className = large ? 'big-word-line' : ''
  for (const [index, word] of displayWords(lines, at).entries()) {
    const span = document.createElement('span')
    span.textContent = word.value
    span.dataset.word = index
    text.append(span)
  }
  if (!text.firstChild) text.textContent = row?.text || ''
  return text
}

function paintWords(root, at, t) {
  const count = timedWords(lines, at, t)
  root?.querySelectorAll('[data-word]').forEach((span, index) => {
    span.classList.toggle('sung', index < count)
  })
}

function renderInlineLyrics(at, t) {
  const row = lines[at]
  $('lines').hidden = !row?.text
  $('focus').classList.toggle('lyrical', !!row?.text)
  if (!row?.text) return
  const previous = document.createElement('p')
  const next = document.createElement('p')
  previous.textContent = lines[at - 1]?.text || ''
  next.textContent = lines[at + 1]?.text || ''
  const current = document.createElement('div')
  const translation = document.createElement('small')
  translation.textContent = prefs.showTranslation === false ? '' : row.translation || ''
  current.append(makeWordSpans(row, at), translation)
  $('lines').replaceChildren(previous, current, next)
  paintWords($('lines'), at, t)
}

function renderFullscreenLyrics(at, t) {
  if (!fullscreenLyrics || !lines.length) return
  const row = lines[at]?.text ? lines[at] : lines.find(item => item.text)
  if (!row) return
  const index = lines.indexOf(row)
  const current = $('big-current')
  if (fullLine !== index || !current.firstChild) {
    fullLine = index
    $('big-lyrics-meta').textContent = `${player.currentTrack?.title || ''}  /  ${player.currentTrack?.artist || ''}`
    $('big-previous').textContent = lines[index - 1]?.text || ''
    $('big-next').textContent = lines[index + 1]?.text || ''
    $('big-translation').textContent = prefs.showTranslation === false ? '' : row.translation || ''
    current.replaceChildren(makeWordSpans(row, index, true))
    $('lyrics-view').classList.remove('lyric-enter')
    void $('lyrics-view').offsetWidth
    $('lyrics-view').classList.add('lyric-enter')
  }
  paintWords(current, index, t)
  const duration = player.duration || 1
  $('lyrics-clock').textContent = `${time(t)} / ${time(duration)}`
  $('lyrics-progress').style.setProperty('--progress', `${Math.min(100, 100 * t / duration)}%`)
  icon($('lyrics-play'), player.playing ? 'pause' : 'play', player.playing ? '暂停' : '播放')
}

function toggleFullscreenLyrics(force) {
  fullscreenLyrics = force === undefined ? !fullscreenLyrics : force
  $('lyrics-view').hidden = !fullscreenLyrics
  document.body.classList.toggle('lyrics-open', fullscreenLyrics)
  if (fullscreenLyrics) {
    $('lyrics-view').focus?.()
    renderClock()
  }
}

function renderClock() {
  if (now < 0 || now !== wall.selected || $('focus').hidden) return
  const duration = player.duration || 0
  const t = scrubbing ? Number($('seek').value) : player.currentTime || 0
  if (!scrubbing) {
    $('seek').disabled = !duration
    $('seek').max = duration || 1
    $('seek').value = t
  }
  $('seek').style.setProperty('--elapsed', `${Math.min(100, 100 * t / (duration || 1))}%`)
  $('clock').textContent = `${time(t)} / ${time(duration)}`
  if (prefs.lyrics === false || !lines.length) return
  const at = currentLine(lines, t)
  if (line !== at) {
    line = at
    renderInlineLyrics(at, t)
  }
  if (!$('lines').hidden) paintWords($('lines'), at, t)
  renderFullscreenLyrics(at, t)
}

async function command(method, args) {
  if (busy) return
  busy = true
  $('play').disabled = true
  try {
    const state = await host.call(`player.${method}`, args)
    updatePlayer(state?.currentTrack ? state : await host.call('player.state'))
  } finally {
    busy = false
    renderFocus()
  }
}

async function toggle() {
  if (!selected() || busy) return
  if (now === wall.selected) return command('toggle')
  const album = selected()
  const full = await albumDetail(album.id)
  if (selected() !== album) return
  if (!full.tracks.length) throw new Error('这张专辑没有可播放的歌曲')
  await command('play', { albumId: album.id, id: full.tracks[0].id })
}

function row(item, action, index) {
  const button = document.createElement('button')
  const label = document.createElement('span')
  const name = document.createElement('strong')
  const byline = document.createElement('small')
  const meta = document.createElement('small')
  name.textContent = item.title
  byline.textContent = item.artist
  label.append(name, byline)
  if (index === undefined) {
    button.append(cover(item))
    meta.textContent = `${item.trackCount} 首`
  } else {
    const order = document.createElement('small')
    order.textContent = String(index + 1).padStart(2, '0')
    button.append(order)
    button.dataset.track = item.id
    button.setAttribute('aria-current', String(item.id === player.currentTrack?.id))
    meta.textContent = time(item.duration)
  }
  button.append(label, meta)
  button.onclick = () => {
    $('sheet').close()
    run(action)
  }
  return button
}

function openSheet(search) {
  $('query').hidden = !search
  $('query').value = ''
  $('heading').textContent = search ? `专辑 · ${wall.albums.length}` : selected().title
  $('rows').replaceChildren()
  $('sheet').showModal()
  if (search) {
    $('query').focus()
    searchAlbums()
  } else {
    const album = selected()
    $('rows').textContent = '正在读取曲目…'
    const request = albumDetail(album.id)
    request.then(full => {
      if (!$('sheet').open || !$('query').hidden || album !== selected()) return
      $('rows').replaceChildren(...full.tracks.map((t, i) => row(t, () => command('play', { id: t.id, albumId: album.id }), i)))
      if (!full.tracks.length) $('rows').textContent = '暂无曲目'
      $('rows').querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' })
    }).catch(error => { if ($('query').hidden) $('rows').textContent = error.message })
  }
}

function searchAlbums() {
  const q = $('query').value.trim().toLowerCase()
  const rows = $('rows')
  rows.replaceChildren()
  rows.scrollTop = 0
  let cursor = 0
  const append = () => {
    let added = 0
    while (cursor < wall.albums.length && added < 30) {
      const i = cursor++
      const album = wall.albums[i]
      if (!`${album.title} ${album.artist}`.toLowerCase().includes(q)) continue
      rows.append(row(album, () => wall.select(i)))
      added++
    }
    if (!rows.children.length) rows.textContent = '没有匹配的专辑'
  }
  append()
  rows.onscroll = () => {
    if (rows.scrollTop + rows.clientHeight > rows.scrollHeight - 160) append()
  }
}

function applyPreferences() {
  document.body.classList.toggle('dim', !!prefs.dim)
  document.body.classList.toggle('hide-labels', prefs.showLabels === false)
  document.body.classList.toggle('reduced', prefs.smoothMotion === false)
  document.body.dataset.theme = prefs.theme || 'night'
  document.body.style.setProperty('--ambient-blur', `${Number(prefs.wallBlur || 28)}px`)
  document.body.dataset.accentMode = prefs.useCoverAccent === false ? 'custom' : 'cover'
  if (prefs.useCoverAccent === false && prefs.accentColor) document.body.style.setProperty('--accent', prefs.accentColor)
  $('dim').setAttribute('aria-pressed', String(!!prefs.dim))
  if ($('setting-dim')) $('setting-dim').checked = !!prefs.dim
  if ($('setting-lyrics')) $('setting-lyrics').checked = prefs.lyrics !== false
  if ($('show-labels')) $('show-labels').checked = prefs.showLabels !== false
  if ($('smooth-motion')) $('smooth-motion').checked = prefs.smoothMotion !== false
  if ($('use-cover-accent')) $('use-cover-accent').checked = prefs.useCoverAccent !== false
  if ($('wall-blur')) $('wall-blur').value = prefs.wallBlur || 28
  if ($('wall-blur-value')) $('wall-blur-value').textContent = prefs.wallBlur || 28
  if ($('accent-color')) $('accent-color').value = prefs.accentColor || '#d7b6ff'
  if ($('auto-full-lyrics')) $('auto-full-lyrics').checked = !!prefs.autoFullLyrics
  if ($('show-translation')) $('show-translation').checked = prefs.showTranslation !== false
  if ($('double-play')) $('double-play').checked = prefs.doublePlay !== false
  if ($('hide-toolbar')) $('hide-toolbar').checked = prefs.hideToolbar !== false
  document.querySelectorAll('[data-setting="theme"] button').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.value === (prefs.theme || 'night')))
  })
}

function openSettings() {
  applyPreferences()
  $('settings').showModal()
}

for (const tab of document.querySelectorAll('[data-settings-tab]')) {
  tab.onclick = () => {
    document.querySelectorAll('[data-settings-tab]').forEach(item => item.classList.toggle('active', item === tab))
    document.querySelectorAll('[data-settings-panel]').forEach(panel => panel.classList.toggle('active', panel.dataset.settingsPanel === tab.dataset.settingsTab))
  }
}
for (const button of document.querySelectorAll('[data-setting="theme"] button')) {
  button.onclick = () => changePreference('theme', button.dataset.value)
}
const settingBindings = [
  ['setting-dim', 'dim'], ['setting-lyrics', 'lyrics'], ['show-labels', 'showLabels'],
  ['smooth-motion', 'smoothMotion'], ['use-cover-accent', 'useCoverAccent'],
  ['auto-full-lyrics', 'autoFullLyrics'], ['show-translation', 'showTranslation'],
  ['double-play', 'doublePlay'], ['hide-toolbar', 'hideToolbar']
]
for (const [id, name] of settingBindings) {
  $(id).onchange = () => changePreference(name, $(id).checked)
}
$('wall-blur').oninput = () => {
  $('wall-blur-value').textContent = $('wall-blur').value
  changePreference('wallBlur', Number($('wall-blur').value))
}
$('accent-color').oninput = () => changePreference('accentColor', $('accent-color').value)

let saving = Promise.resolve()
function changePreference(name, value) {
  prefs[name] = value
  if (name === 'lyrics' && value === false) toggleFullscreenLyrics(false)
  applyPreferences()
  renderFocus()
  saving = saving.then(() => host.call('preferences.write', { value: prefs })).catch(e => toast(e.message))
}

let idleTimer
function revealControls() {
  document.body.classList.remove('idle')
  clearTimeout(idleTimer)
  idleTimer = setTimeout(() => {
    if (prefs.hideToolbar !== false && player.playing && !$('sheet').open && !$('focus').hidden) document.body.classList.add('idle')
  }, 3000)
}
for (const event of ['pointermove', 'pointerdown', 'keydown']) document.addEventListener(event, revealControls)

$('play').onclick = () => run(toggle)
for (const action of ['previous', 'next', 'mode']) $(action).onclick = () => run(() => command(action))
$('captions').onclick = () => changePreference('lyrics', prefs.lyrics === false)
$('lyrics-full').onclick = () => toggleFullscreenLyrics()
$('lyrics-close').onclick = () => toggleFullscreenLyrics(false)
$('lyrics-play').onclick = () => run(() => player.currentTrack ? command('toggle') : toggle())
$('lyrics-previous').onclick = () => run(() => command('previous'))
$('lyrics-next').onclick = () => run(() => command('next'))
$('dim').onclick = () => changePreference('dim', !prefs.dim)
$('seek').oninput = () => { scrubbing = true; renderClock() }
$('seek').onchange = () => run(async () => {
  try { await command('seek', { value: Number($('seek').value) }) }
  finally { scrubbing = false; renderClock() }
})
$('seek').onpointercancel = () => { scrubbing = false; renderClock() }
$('now').onclick = () => now < 0 ? run(() => command('toggle')) : wall.select(now)
$('find').onclick = () => openSheet(true)
$('list').onclick = () => openSheet(false)
$('sheet').onclose = () => { $('rows').onscroll = null }
$('close').onclick = () => $('sheet').close()
$('sheet').onclick = e => {
  if (e.target !== $('sheet')) return
  const r = e.target.getBoundingClientRect()
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close()
}
$('query').oninput = searchAlbums
$('query').onkeydown = e => {
  if (e.key !== 'Enter' || e.isComposing) return
  e.preventDefault()
  $('rows').querySelector('button')?.click()
}
$('random').onclick = () => wall.step(1 + Math.floor(Math.random() * (wall.albums.length - 1)))
$('settings-button').onclick = openSettings
$('settings-close').onclick = () => $('settings').close()
$('fullscreen').onclick = () => run(() => host.call('host.fullscreen'))
$('retry').onclick = () => location.reload()
$('back').onclick = () => run(() => host.call('host.exit'))
document.addEventListener('keydown', e => {
  if ($('settings').open) return
  if (e.key === 'Escape' && fullscreenLyrics) {
    toggleFullscreenLyrics(false)
    e.preventDefault()
    return
  }
  if ($('sheet').open || !wall.albums.length || e.altKey || e.metaKey || e.ctrlKey || e.target.matches('input')) return
  if (e.key === 'Escape') wall.select(now < 0 ? wall.selected : now)
  else if (e.key === '/') openSheet(true)
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') wall.step(e.key === 'ArrowLeft' ? -1 : 1)
  else if (e.key === ' ' && !e.target.matches('button')) run(() => player.currentTrack ? command('toggle') : toggle())
  else return
  e.preventDefault()
})

async function start() {
  host = await connectExperience()
  const { methods } = await host.call('host.capabilities')
  const required = [
    'library.list', 'library.album', 'player.state', 'player.play', 'player.toggle', 'player.seek',
    'player.next', 'player.previous', 'player.mode', 'player.lyrics', 'preferences.read', 'preferences.write'
  ]
  const missing = required.filter(m => !methods.includes(m))
  if (missing.length) throw new Error(`请更新宿主或检查插件权限：${missing.join('、')}`)
  parent.postMessage({ type: 'twilight-experience-tone', tone: 'night' }, '*')
  $('fullscreen').hidden = !methods.includes('host.fullscreen')
  const motion = value => document.body.classList.toggle('reduced', !!value?.reducedMotion)
  host.on('appearance', motion)
  if (methods.includes('host.environment')) motion(await host.call('host.environment'))
  prefs = await host.call('preferences.read') || {}
  applyPreferences()
  updatePlayer(await host.call('player.state'))
  revealControls()
  host.on('player', updatePlayer)
  host.on('library', () => {
    clearTimeout(refreshTimer)
    refreshTimer = setTimeout(refresh, 900)
  })
  await refresh()
}
start().catch(error => showMessage('专辑墙未能打开', error.message))
