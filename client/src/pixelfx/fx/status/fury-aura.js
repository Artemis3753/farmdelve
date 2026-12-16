// FarmDelve: 보스가 중첩마다 강해지는 것을 보이려고 새로 쓴 오라. 혀를 겹겹이 칠하는 방식은 shadow-flames에서 왔고,
// 그쪽은 Sprite Fusion's open-source fire (https://www.spritefusion.com/pixel-art-vfx/fire),
// MIT License, Copyright (c) 2026 Hugo Duprez를 고친 것이다.
import { cycle, fit, rng, noise2, clamp, lerp, TAU, WHITE } from "../../core/index.js";

export const meta = {
  name: "Fury aura",
  desc: "A big body seethes: jagged crimson flames lick up round it, the floor cracks hot, embers rise, an anger mark throbs; intensity 0..1 makes it taller, denser and hotter.",
  tags: ["status", "rage", "enrage", "aura", "buff", "boss", "fire", "loop"],
  size: [128, 128],
  origin: [64, 112],
  duration: 1.2,
  loop: true,
  fps: 30,
  bg: "ground",
  options: {
    palette: ["#1a0208", "#4a0612", "#8a0c1c", "#c81828", "#ff3a30", "#ff8a3a", "#ffd27a", "#ffffff"],
    intensity: 1,
    seed: 3,
  },
};

const D = meta.duration;
// 몸 크기(이펙트 px). 3×3칸 보스 그림을 1.25배로 그린 실루엣에 맞춘 값이고, o.actor가 오면 그쪽을 따른다.
const BODY_W = 50, BODY_H = 54;
const GW = 128, GH = 128, GX = 64, GY = 116;

function body(o) {
  const w = o.actor?.w ?? BODY_W, h = o.actor?.h ?? BODY_H;
  return { rx: w / 2, ry: h / 2, cy: -h / 2 + 2 };
}
// 고동: 강할수록 한 바퀴에 더 자주 뛰어 다급해 보인다(정수 번이라 이음매가 없다).
function beat(t, I) {
  const n = I > 0.6 ? 2 : 1, ph = ((t / D) * n) % 1;
  return Math.exp(-ph * 8);
}
const loopN = (t, v, seed, s = 3) => noise2(Math.cos((TAU * t) / D) * s + v, Math.sin((TAU * t) / D) * s, seed);
// 모서리가 둥근 네모(p=6)의 반지름: 보스 실루엣이 둥근 통보다 네모에 가깝다
const edge = (a, rx, ry) => (Math.abs(Math.sin(a) / rx) ** 6 + Math.abs(Math.cos(a) / ry) ** 6) ** (-1 / 6);

// 혀: 몸 윤곽에서 위로 솟는다. 위쪽이 길고 옆은 짧으며 바깥으로 기운다.
function tongues(o, I, t, b) {
  const { rx, ry, cy } = body(o), n = Math.round(lerp(11, 23, I)), out = [];
  for (let i = 0; i < n; i++) {
    const g = rng(o.seed, i, 41);
    const a = lerp(-2.2, 2.2, (i + 0.5) / n) + g.range(-0.1, 0.1);
    const R = edge(a, rx, ry), sx = Math.sin(a), sy = -Math.cos(a);
    const bx = sx * R, by = cy + sy * R;
    const up = clamp(-sy * 0.5 + 0.5);
    const m = g.int(1, 3), ph = g.range(0, TAU);
    const flick = 0.7 + 0.3 * Math.sin((TAU * t * m) / D + ph);
    const L = (lerp(6, 10, I) + lerp(5, 26, I) * up ** 1.5) * flick * g.range(0.75, 1.2) * (1 + 0.25 * b);
    const w = lerp(2.4, 4, I) * g.range(0.8, 1.2) * (0.75 + 0.4 * up);
    out.push({ bx, by, L, w, lean: sx * lerp(0.6, 0.2, up), n: i });
  }
  return out;
}

// 혀를 바깥 테두리부터 속까지 겹겹이 격자에 칠한다. 칸마다 가장 뜨거운 단계가 남는다.
const LAYERS = [[1, 1, 0], [0.75, 0.85, 1], [0.5, 0.64, 2], [0.28, 0.42, 3]];
function rasterize(o, I, t, b) {
  const grid = new Int8Array(GW * GH).fill(-1);
  const set = (x, y, v) => {
    const i = Math.round(x) + GX, j = Math.round(y) + GY;
    if (i >= 0 && j >= 0 && i < GW && j < GH && grid[j * GW + i] < v) grid[j * GW + i] = v;
  };
  for (const tg of tongues(o, I, t, b))
    for (const [lw, lh, tone] of LAYERS) {
      const H = tg.L * lh;
      for (let r = 0; r <= H; r++) {
        const u = r / Math.max(1, H);
        const half = tg.w * lw * Math.pow(1 - u, 0.9) * Math.min(1, (r + 2) / 3) + loopN(t, r * 0.5 + tg.n * 3, tg.n + 20, 4) * 0.8;
        if (half < 0.35) continue;
        const sway = loopN(t, r * 0.25 + tg.n * 7, tg.n + 9, 3) * 2.2 * u * u;
        const cx = tg.bx + tg.lean * r + sway, y = tg.by - r;
        for (let x = Math.round(cx - half); x <= Math.round(cx + half); x++) set(x, y, tone);
      }
    }
  return grid;
}

// 발밑 균열: 발 양옆에서 바깥으로 갈라진다. 시드마다 한 번 만든다.
const CRACKS = new Map();
function cracks(seed, rx) {
  const key = seed * 1000 + rx;
  if (CRACKS.has(key)) return CRACKS.get(key);
  const out = [];
  for (let k = 0; k < 6; k++) {
    const g = rng(seed, k, 77), dir = k % 2 ? 1 : -1;
    let x = dir * (rx - g.range(4, 8)), y = g.range(-3, 1);
    const pts = [[x, y]];
    for (let s = 0; s < 9; s++) {
      x += dir * g.range(1.5, 2.5);
      y = clamp(y + g.range(-1, 1), -4, 2);
      pts.push([x, y]);
    }
    out.push(pts);
  }
  CRACKS.set(key, out);
  return out;
}

export function drawBack(p, t, o) {
  const I = clamp(o.intensity), C = fit(o.palette, 8), b = beat(t, I), { rx, ry, cy } = body(o);
  // 몸을 감싼 검붉은 기운: 위로 부푼 반투명 막(단계 세 개라 매끈한 그러데이션이 아니다)
  const hx = rx + 3 + 4 * I, top = ry + 4 + 12 * I;
  for (let y = Math.floor(cy - top - 4); y <= 2; y++)
    for (let x = Math.floor(-hx - 2); x <= hx + 2; x++) {
      const ny = y < cy ? (y - cy) / (top + loopN(t, x * 0.15, 5, 2) * 3) : (y - cy) / (ry + 2);
      const q = (Math.abs(x / hx) ** 4 + Math.abs(ny) ** 4) ** 0.25;
      if (q > 1) continue;
      const a = q > 0.9 ? 0.14 : q > 0.75 ? 0.24 : 0.34;
      p.blend(x + 0.5, y + 0.5, C[2], a * (0.5 + 0.5 * I));
    }
  // 단계 → 색. 약할 땐 검붉은 불, 강할수록 속이 주황·노랑으로 달아오른다
  const TONE = [C[1], C[3], I < 0.4 ? C[3] : C[4], I < 0.4 ? C[4] : I < 0.75 ? C[5] : C[6]];
  const grid = rasterize(o, I, t, b), m = markAt(o);
  for (let j = 0; j < GH; j++)
    for (let i = 0; i < GW; i++) {
      const v = grid[j * GW + i], x = i - GX + 0.5, y = j - GY + 0.5;
      // 분노 마크 둘레는 비워 둔다: 붉은 불 위의 붉은 마크는 읽히지 않는다
      if (v >= 0 && Math.hypot(x - m.x, y - m.y) > 11) p.px(x, y, TONE[v]);
    }
  // 발밑 균열: 어두운 틈 속에서 고동마다 달아올랐다 식는다
  if (I > 0.3) {
    const len = Math.round(lerp(3, 8, (I - 0.3) / 0.7)), hot = b > 0.4 ? C[6] : C[5];
    for (const pts of cracks(o.seed, rx).slice(0, Math.round(lerp(2, 6, I))))
      for (let s = 1; s <= len; s++) {
        const [x0, y0] = pts[s - 1], [x1, y1] = pts[s];
        p.line(x0, y0 + 1, x1, y1 + 1, C[0]);
        p.line(x0, y0, x1, y1, s < len * 0.6 ? hot : C[3]);
        p.glowLine(x0, y0, x1, y1, 2, C[4], 0.25 + 0.3 * b);
      }
  }
  // 바닥에 고이는 붉은 열기, 몸 둘레의 붉은 빛
  p.glow(0, -2, 30 + 14 * I, C[3], 0.2 + 0.3 * I + 0.2 * b);
  p.glow(0, cy - ry * 0.3, rx + 8 + 16 * I, C[4], 0.12 + 0.22 * I + 0.1 * b);
  // 혀끝에서 떨어져 오르는 불꽃 조각
  cycle(t, D, Math.round(lerp(4, 14, I)), o.seed + 7, (r) => r.range(0.3, 0.55), (age, L, r) => {
    const u = age / L, x = r.range(-rx * 0.9, rx * 0.9), y = cy - ry - lerp(2, 16, I) * r.range(0.4, 1) - u * r.range(8, 16);
    const rad = (1 - u) * r.range(1, 1.8) * (0.8 + 0.4 * I);
    p.circle(x, y, rad + 0.5, C[3]);
    if (rad > 0.9) p.px(x, y, I > 0.6 ? C[6] : C[5]);
  });
  // 뒤로 오르는 불티
  cycle(t, D, Math.round(lerp(5, 18, I)), o.seed + 5, (r) => r.range(0.5, 0.9), (age, L, r) => {
    const u = age / L, x = r.range(-rx, rx) + Math.sin(u * 5 + r.range(0, TAU)) * 2, y = cy - ry * r.range(0.6, 1) - u * r.range(14, 30) * (0.6 + 0.6 * I);
    p.px(x, y, u < 0.3 ? C[6] : u < 0.6 ? C[5] : C[3]);
    p.glow(x, y, 3, C[4], 0.3 * (1 - u));
  });
}

// 분노 마크: 가운데 십자 틈을 두고, 모서리가 틈 쪽을 향한 굵은 ㄴ자 네 개. arm이 갈래 길이라 고동마다 커진다.
function markOn(i, j, arm) {
  // 한 사분면만 보고 나머지는 거울로 접는다(틈은 가운데 4px)
  const x = i < 0 ? -i - 1 : i, y = j < 0 ? -j - 1 : j;
  if (x < 2 || y < 2 || x > arm + 1 || y > arm + 1) return false;
  const bar = (x <= 3 && y <= arm + 1) || (y <= 3 && x <= arm + 1);
  return bar && !(x === 2 && y === 2);
}
const markAt = (o) => { const { rx, ry, cy } = body(o); return { x: Math.round(rx * 0.8), y: Math.round(cy - ry - 9) }; };
function mark(p, x, y, arm, C) {
  const X0 = Math.round(x), Y0 = Math.round(y), E = arm + 3;
  for (let j = -E; j < E; j++)
    for (let i = -E; i < E; i++) {
      const X = X0 + i + 0.5, Y = Y0 + j + 0.5;
      if (markOn(i, j, arm)) p.px(X, Y, !markOn(i, j - 1, arm) ? C[6] : !markOn(i, j + 1, arm) ? C[3] : C[4]);
      else if (markOn(i - 1, j, arm) || markOn(i + 1, j, arm) || markOn(i, j - 1, arm) || markOn(i, j + 1, arm)) p.px(X, Y, C[0]);
    }
  p.glow(x, y, arm * 2 + 4, C[4], 0.3);
}

export function draw(p, t, o) {
  const I = clamp(o.intensity), C = fit(o.palette, 8), b = beat(t, I), { rx, ry, cy } = body(o);
  // 머리 오른쪽 위의 분노 마크. 몸 바깥이라 떨리는 몸을 가리지 않는다
  const m = markAt(o);
  mark(p, m.x, m.y, b > 0.35 ? 6 : 5, C);
  // 앞쪽은 가장자리의 불티 몇 개만
  cycle(t, D, Math.round(lerp(2, 7, I)), o.seed + 9, (r) => r.range(0.5, 0.9), (age, L, r) => {
    const u = age / L, side = r.chance(0.5) ? -1 : 1, x = side * (rx + r.range(-1, 4)), y = cy + r.range(0, ry * 0.6) - u * r.range(18, 30);
    p.px(x, y, u < 0.4 ? WHITE : C[5]);
  });
}
