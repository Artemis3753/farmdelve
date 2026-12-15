// 바닥 회복템이 돋을 때의 빛: 새싹 둘레에서 반짝이 일곱이 휘어 들어와 한 점에 모이고(0~0.28초), 팡 터지며 고리가 퍼진다.
// 새싹 그림은 SpriteLayer가 그린다. FarmDelve가 새로 쓴 것(pixelfx 형식: meta + create). 원점은 새싹 칸의 바닥 가운데다.
import { Lights, Rng, fit, clamp, ease, TAU, WHITE, scale } from '../../core/index.js'

export const meta = {
  name: 'Sprout gather',
  desc: 'Twinkles curl in from a ring round the sprout, meet in a white pop and a ring snaps out.',
  size: [48, 40],
  origin: [24, 34],
  duration: 0.5,
  loop: false,
  fps: 30,
  options: { palette: ['#0E3A1E', '#1F6B33', '#3FAE55', '#7EE07A', '#C8FFB0', '#FFFFFF'], seed: 5 },
}

// 새싹 몸통의 가운데(발밑에서 위로). 반짝이가 모이는 점이다.
const CY = -7
const MEET = 0.28

// 십자 반짝이(pixelfx pickups/_lib의 glint와 같은 모양)
function glint(p, x, y, arm, c, k) {
  const n = Math.round(arm), X = Math.floor(x), Y = Math.floor(y)
  for (let d = 1; d <= n; d++) { const cc = d === n && n > 1 ? scale(c, 0.8) : c; p.px(X + d, Y, cc); p.px(X - d, Y, cc); p.px(X, Y + d, cc); p.px(X, Y - d, cc) }
  p.px(X, Y, n > 0 ? WHITE : c)
  p.glow(X + 0.5, Y + 0.5, 3 + n * 2, c, k)
}

export function create(o) {
  const C = fit(o.palette, 6), R = new Rng(o.seed), lights = new Lights()
  // 위에서 본 바닥이라 고리는 가로로 긴 타원이다(세로 0.7배).
  const motes = Array.from({ length: 7 }, (_, i) => ({
    a: (i / 7) * TAU + R.range(-0.25, 0.25), r: R.range(13, 17), turn: (i % 2 ? 1 : -1) * R.range(1.2, 2), d: R.range(0, 0.07), size: i % 3 === 0 ? 2 : 1, tr: [],
  }))
  let t = 0
  return {
    update(dt) {
      t += dt
      lights.update(dt)
    },
    draw(p) {
      for (const m of motes) {
        const u = clamp((t - m.d) / (MEET - m.d))
        if (t < m.d || u >= 1) continue
        // 처음엔 느리게, 모일 때 빨라진다(ease in). 돌면서 들어와서 곧은 줄이 안 된다.
        const k = ease.inCubic(u), r = m.r * (1 - k), a = m.a + m.turn * k
        const x = Math.cos(a) * r, y = CY + Math.sin(a) * r * 0.7
        for (let j = 1; j <= 2; j++) {
          const kj = ease.inCubic(clamp(u - j * 0.06)), rj = m.r * (1 - kj), aj = m.a + m.turn * kj
          p.dot(Math.cos(aj) * rj, CY + Math.sin(aj) * rj * 0.7, j === 1 ? C[3] : C[2], 1 - j * 0.25)
        }
        // 흰 처치 연기 위에서도 보이게 팔은 중간 초록(C[2]·C[3]), 가운데만 희게
        glint(p, x, y, u > 0.85 ? 0 : m.size, u < 0.6 ? C[3] : C[2], 0.45)
      }
      // 팡: 흰 원반이 잠깐, 빛이 크게 한 번
      const f = t - MEET
      if (f >= 0 && f < 0.07) { p.circle(0, CY, 3.5 * (1 - f / 0.07) + 1, WHITE); p.glow(0, CY, 12, C[4], 0.7 * (1 - f / 0.07)) }
      // 고리는 발밑 바닥에 납작하게 퍼진다(세로 0.45배). 공중 고리보다 '땅에 박혔다'로 읽힌다.
      const u = (t - MEET) / 0.2
      if (u > 0 && u < 1) {
        const rx = 3 + 11 * ease.outExpo(u), ry = rx * 0.45, n = Math.ceil(rx * 4)
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU
          // 점선처럼 끊겨 사라지게: 뒤로 갈수록 빠지는 점이 늘어난다
          if (u > 0.5 && (i % 3 === 0 || (u > 0.75 && i % 3 === 1))) continue
          p.dot(Math.cos(a) * rx, -1 + Math.sin(a) * ry, u < 0.3 ? WHITE : C[4], 1)
        }
        p.glow(0, -1, rx, C[3], 0.25 * (1 - u))
      }
      lights.draw(p)
    },
  }
}
