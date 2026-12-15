// Effective defaults for the overlay fields the plugin lets users edit.
export const DEFAULT_CONFIG = {
  appearance: {
    backgroundColor: '#000000',
    backgroundOpacity: 100,
    textColor: '#ffffff',
    visualizerColor: '#a89de3',
    fontScale: 100,
    collapsedRadius: 25,
    expandedRadius: 58,
    audioReactive: true
  },
  layout: {
    collapsedWidth: 212,
    collapsedHeight: 48,
    expandedWidth: 430,
    anchor: 'center',
    offsetX: 0,
    offsetY: 12,
    display: 'main-window'
  },
  components: {
    cover: true,
    visualizer: true,
    lyric: true,
    progress: true,
    time: true,
    skip: true
  },
  behavior: {
    collapseDelayMs: 420,
    motion: 'normal',
    visibility: 'always'
  }
}
