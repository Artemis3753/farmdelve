// 스피커. 소리 파일을 받아 두고 이름으로 재생하고, 음소거와 음량 설정을 기억한다. 어느 사건에 어느 소리인지는 sounds.js가
// 정한다.
//
// 효과음과 음악은 다른 방식으로 튼다. 효과음은 Web Audio로 미리 풀어 메모리에 둔다 — 누른 순간 나야 하고 여러
// 개가 겹친다. 음악은 <audio>로 흘려 받는다 — 풀어 두면 한 곡이 약 18MB(52초 × 44100 × 2채널 × 4바이트)다.

// 이름 → 파일(public/sound, 팩의 원래 이름).
const SOUND_FILES = {
  auto: 'Impact2',
  thrust: 'Slash',
  swing: 'Whoosh2',
  slam: 'Impact',
  crit: 'Hit8',
  chargeWarn: 'Alert',
  rootsWarn: 'Magic1',
  volleyWarn: 'Alert2',
  volleyShot: 'Hit9',
  cork: 'Bounce',
  spin: 'Whoosh2',
  rage: 'Fire',
  till: 'Explosion2',
  hurt: 'Voice10',
  enrage: 'Alert4',
  burst: 'Explosion',
  burstTick: 'Fire3',
  heal: 'Heal',
  sproutDrop: 'Bounce4',
  pickup: 'Bonus2',
  die: 'Hit3',
  lose: 'GameOver3',
  win: 'LevelUp1',
  plant: 'Grass',
  harvest: 'Coin2',
  seed2: 'Coin2',
  seed3: 'Gold1',
  seed4: 'Success4',
  upOk: 'Success1',
  upFail: 'Cancel2',
  equip: 'Accept5',
  discard: 'Cancel2',
  door: 'Menu12',
  reject: 'Menu11',
}

// 화면 이름(App의 screen) → 음악(public/music).
//
// 음량이 곡마다 다른 이유: 원본의 크기가 -17~-23 LUFS로 제각각이라 같은 값이면 작은 곡만 작게 들린다. 최대 음량도
// 효과음보다 9dB쯤 커서 효과음(SOUND_VOLUME)보다 낮게 튼다. 던전만 다른 화면보다 약 3dB 낮다 — 타격음이 묻히면 안 된다.
// 온실·대장간·거처는 곡에 효과음(물방울, 화덕과 모루, 모닥불과 비)을 섞어 둔 파일이다(J 결정, 2026-12-20).
//
// restart: 다시 틀 때 처음부터. 던전은 새 판이 새 시작으로 들려야 한다(J 결정, 2026-12-01).
const MUSIC = {
  // 홈은 차분해야 해서 맞춘 값보다 약 3dB 낮다. Chill에 시냇물 소리를 섞어 둔 파일이다(J 결정, 2026-12-20).
  main: { file: 'ChillRiver', volume: 0.28 },
  hall: { file: 'Intro', volume: 0.32 },
  // 연습장은 단수 방의 곡이 이어진다. 시간에 쫓기는 곳이 아니다.
  training: { file: 'Intro', volume: 0.32 },
  greenhouse: { file: 'GoodTimeDrops', volume: 0.37 },
  smithy: { file: 'RoadForge', volume: 0.36 },
  shelter: { file: 'DreamRain', volume: 0.4 },
  dungeon: { file: 'Fight', volume: 0.19, restart: true },
  // 지하 저장고(11단부터). 고르는 규칙은 hall.js의 dungeonMusic.
  deepDungeon: { file: 'Manor', volume: 0.25, restart: true },
}

// 이름 → 재생 속도(없으면 1). 씨앗 2개는 1개와 같은 파일을 높게 틀어서 "하나 더"로 들리게 한다(J 결정, 2026-12-10).
const SOUND_RATES = { seed2: 1.25 }

const SOUND_VOLUME = 0.6

const MUTED_KEY = 'muted'

// 설정 창의 음량(0~1). 위의 SOUND_VOLUME과 곡별 volume에 곱한다 — 1이 지금까지 들리던 크기다. 곡마다 맞춰 둔
// 비율이 그대로 남도록 값을 덮어쓰지 않고 곱한다.
const VOLUME_KEYS = { music: 'musicVolume', sound: 'soundVolume' }

let muted = readMuted()
const volumes = { music: readVolume('music'), sound: readVolume('sound') }
let context = null
let output = null
// 파일 이름 → 풀어 둔 소리.
const buffers = new Map()
// 파일 이름 → <audio>. 한 번 만든 것을 다시 써서, 돌아오면 멈춘 곳부터 이어진다.
const tracks = new Map()
let currentTrack = null
// currentTrack의 MUSIC 항목. 음량을 다시 계산할 때 곡의 기본값이 필요하다.
let currentMusic = null

// 브라우저가 쿠키·저장소를 막아 두면 localStorage를 읽는 것만으로 오류가 난다. 소리 설정 때문에 게임이 안 뜨면
// 안 되므로 삼킨다.
function readMuted() {
  try {
    return localStorage.getItem(MUTED_KEY) === '1'
  } catch {
    return false
  }
}

function clampVolume(value) {
  return Math.min(1, Math.max(0, value))
}

// 저장한 적이 없거나 숫자가 아니면 1이다. Number(null)과 Number('')가 0이라, 그냥 바꾸면 처음 온 사람이
// 아무 소리도 못 듣는다.
function readVolume(kind) {
  try {
    const raw = localStorage.getItem(VOLUME_KEYS[kind])
    if (!raw) return 1
    const value = Number(raw)
    return Number.isFinite(value) ? clampVolume(value) : 1
  } catch {
    return 1
  }
}

// 음소거와 음량 설정을 효과음 출력과 지금 곡에 반영한다.
function applyVolumes() {
  if (output) output.gain.value = muted ? 0 : SOUND_VOLUME * volumes.sound
  if (currentTrack) currentTrack.volume = currentMusic.volume * volumes.music
}

async function loadSound(file) {
  try {
    const res = await fetch(`/sound/${file}.mp3`)
    if (!res.ok) throw new Error(String(res.status))
    buffers.set(file, await context.decodeAudioData(await res.arrayBuffer()))
  } catch (err) {
    // 소리 하나가 없어도 게임은 돌아야 한다. playSound가 없는 소리를 건너뛴다.
    console.warn(`audio: could not load ${file} (${err.message})`)
  }
}

// 음악을 지금 상태(음소거, 보이는 탭인가)에 맞춘다. 첫 입력 전이면 브라우저가 play()를 거절하고, 첫 입력 때
// unlock이 다시 부른다.
function syncMusic() {
  if (!currentTrack) return
  if (muted || document.hidden) currentTrack.pause()
  else currentTrack.play().catch(() => {})
}

// 브라우저는 사용자가 누르기 전에는 소리를 막는다(autoplay policy). 그래서 첫 입력에서 만들고 받는다 — 첫 화면이
// 뜨는 동안에는 소리를 하나도 받지 않는다는 뜻이기도 하다. 그 뒤에도 브라우저가 다시 멈출 수 있어서(전화, 절전)
// 리스너를 떼지 않는다.
function unlock() {
  if (!context) {
    context = new AudioContext()
    output = context.createGain()
    applyVolumes()
    output.connect(context.destination)
    for (const file of new Set(Object.values(SOUND_FILES))) loadSound(file)
  }
  if (context.state !== 'running') context.resume().catch(() => {})
  if (currentTrack?.paused) syncMusic()
}

// 앱이 뜰 때 한 번 부른다(main.jsx).
export function startAudio() {
  window.addEventListener('pointerdown', unlock)
  window.addEventListener('keydown', unlock)
  // 다른 탭을 보는 동안 음악만 계속 들리지 않게 한다.
  document.addEventListener('visibilitychange', syncMusic)
}

// 아직 막혀 있거나 안 받아진 소리는 버린다. 쌓아 두면 풀리는 순간 한꺼번에 터진다.
export function playSound(name) {
  const buffer = buffers.get(SOUND_FILES[name])
  if (muted || !buffer || context.state !== 'running') return
  const source = context.createBufferSource()
  source.buffer = buffer
  source.playbackRate.value = SOUND_RATES[name] ?? 1
  source.connect(output)
  source.start()
}

// 없는 이름(null)을 주면 음악을 멈춘다.
export function playMusic(screen) {
  const music = MUSIC[screen]
  let next = null
  if (music) {
    next = tracks.get(music.file)
    if (!next) {
      next = new Audio()
      // 음소거나 첫 입력 전에는 받지 않는다. play()가 불릴 때 받기 시작한다.
      next.preload = 'none'
      next.src = `/music/${music.file}.mp3`
      next.loop = true
      tracks.set(music.file, next)
    }
  }
  if (next === currentTrack) return
  if (music?.restart) next.currentTime = 0
  currentTrack?.pause()
  currentTrack = next
  currentMusic = music
  applyVolumes()
  syncMusic()
}

export function isMuted() {
  return muted
}

export function setMuted(value) {
  muted = value
  // 이미 나고 있는 긴 소리(패배음 1.5초)도 바로 끊는다.
  applyVolumes()
  syncMusic()
  try {
    localStorage.setItem(MUTED_KEY, muted ? '1' : '0')
  } catch {
    // 저장이 막혀 있으면 이번 방문에만 적용된다.
  }
}

export function getVolume(kind) {
  return volumes[kind]
}

export function setVolume(kind, value) {
  volumes[kind] = clampVolume(value)
  applyVolumes()
  try {
    localStorage.setItem(VOLUME_KEYS[kind], String(volumes[kind]))
  } catch {
    // 저장이 막혀 있으면 이번 방문에만 적용된다.
  }
}
