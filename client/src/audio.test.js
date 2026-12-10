import { beforeEach, describe, expect, test, vi } from 'vitest'

// audio.js는 저장값을 모듈을 읽는 순간에 읽고 곡을 모듈 안에 쌓아 둔다. 케이스마다 새로 읽어야 서로 섞이지 않는다.
let stored
let tracks

class FakeAudio {
  constructor() {
    this.volume = 1
    this.paused = true
    this.currentTime = 0
    tracks.push(this)
  }

  play() {
    this.paused = false
    return Promise.resolve()
  }

  pause() {
    this.paused = true
  }
}

async function loadAudio() {
  vi.resetModules()
  return import('./audio.js')
}

beforeEach(() => {
  stored = new Map()
  tracks = []
  vi.stubGlobal('localStorage', {
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, String(value)),
  })
  vi.stubGlobal('Audio', FakeAudio)
  vi.stubGlobal('document', { hidden: false })
})

describe('volume settings', () => {
  test('V1: both volumes start at 100% when nothing is stored', async () => {
    const audio = await loadAudio()
    expect(audio.getVolume('music')).toBe(1)
    expect(audio.getVolume('sound')).toBe(1)
  })

  test('V2: a changed volume is stored and leaves the other kind alone', async () => {
    const audio = await loadAudio()
    audio.setVolume('music', 0.3)
    expect(audio.getVolume('music')).toBe(0.3)
    expect(audio.getVolume('sound')).toBe(1)

    const reloaded = await loadAudio()
    expect(reloaded.getVolume('music')).toBe(0.3)
    expect(reloaded.getVolume('sound')).toBe(1)
  })

  test('V2: a volume of 0 survives a reload', async () => {
    const audio = await loadAudio()
    audio.setVolume('sound', 0)
    expect((await loadAudio()).getVolume('sound')).toBe(0)
  })

  test('V3: values outside 0 to 1 are clamped', async () => {
    const audio = await loadAudio()
    audio.setVolume('music', -1)
    audio.setVolume('sound', 2)
    expect(audio.getVolume('music')).toBe(0)
    expect(audio.getVolume('sound')).toBe(1)

    stored.set('musicVolume', '5')
    expect((await loadAudio()).getVolume('music')).toBe(1)
  })

  test('V4: a broken stored value falls back to 100%', async () => {
    stored.set('musicVolume', 'abc')
    stored.set('soundVolume', '')
    const audio = await loadAudio()
    expect(audio.getVolume('music')).toBe(1)
    expect(audio.getVolume('sound')).toBe(1)
  })

  test('V5: blocked storage still applies the volume for this visit', async () => {
    const blocked = () => {
      throw new Error('blocked')
    }
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked })
    const audio = await loadAudio()
    expect(audio.getVolume('music')).toBe(1)
    audio.setVolume('music', 0.5)
    expect(audio.getVolume('music')).toBe(0.5)
  })

  test('V6: the playing track changes at once, from its own base volume', async () => {
    const audio = await loadAudio()
    audio.playMusic('main')
    const village = tracks[0]
    expect(village.volume).toBeCloseTo(0.2)

    audio.setVolume('music', 0.5)
    expect(village.volume).toBeCloseTo(0.1)

    // 설정을 바꾼 뒤에 처음 트는 곡도 같은 비율을 받는다.
    audio.playMusic('greenhouse')
    expect(tracks[1].volume).toBeCloseTo(0.15)

    // 이미 만들어 둔 곡으로 돌아올 때도 그사이 바뀐 값이 적용된다.
    audio.setVolume('music', 1)
    audio.playMusic('main')
    expect(village.volume).toBeCloseTo(0.2)
  })

  test('V7: moving a slider while muted does not unmute', async () => {
    const audio = await loadAudio()
    audio.setMuted(true)
    audio.playMusic('main')
    audio.setVolume('music', 0.5)
    expect(audio.isMuted()).toBe(true)
    expect(tracks[0].paused).toBe(true)
  })
})
