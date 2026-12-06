// 무거운 한 방(치명타, Overhead Slam)을 맞힌 순간 그림만 잠깐 멈추는 시계(히트스톱).
//
// 규칙과 타이머, 순위 기록에 쓰는 시간은 그대로 흐른다. 멈추는 것은 그림이 읽는 시계뿐이다. 그림 레이어 넷
// (useMotions·SpriteLayer·EffectLayer·LightLayer)이 각자 시각을 읽으므로, 시계를 (실제 시각, 멈춤 목록)의
// 순수 함수로 만들어 넷이 같은 값을 얻게 한다 — slowMotion.js와 같은 이유다.
//
// 멈춘 만큼을 영영 뒤처진 채로 두면, 치명타가 이어질수록 그림이 규칙에서 점점 멀어진다. 그래서 "멈춤 → 따라잡기"다.
// 멈춰 있는 동안 시계는 서 있고, 풀리면 실제보다 CATCH_UP_RATE배 빠르게 흘러 뒤처진 만큼(lag)을 갚은 뒤 다시
// 1배로 돌아간다. 시계는 한 번도 뒤로 가지 않고, 실제 시각을 넘지도 않는다.

import { slowedNow } from './slowMotion.js'

// 멈추는 길이(실제 ms). 50~70ms면 사람 눈에 "걸렸다"로 읽히고 조작이 굼뜨게 느껴지지는 않는다.
export const HIT_STOP_MS = 60

// 따라잡는 동안의 속도(실제 시간 대비). 2배면 멈춘 길이만큼 갚는 데 같은 길이가 들지만 화면이 뚝 건너뛰는 것
// 같아서, 1.5배로 두고 2배 길이(120ms)에 걸쳐 갚는다.
export const CATCH_UP_RATE = 1.5

// 뒤처짐의 상한(ms). 멈춤이 겹겹이 몰려도(광역 치명타가 한 번에 여럿, 연타) 그림이 이보다 더 뒤처지지 않는다.
// 상한에 닿으면 새 멈춤은 그만큼만 더해진다.
export const MAX_LAG_MS = 120

// 다 갚은 멈춤을 목록에서 치우기 전에 두는 여유(ms). rAF의 now는 프레임 시작 시각이라 조금 이를 수 있어서,
// 막 끝난 멈춤을 바로 지우면 그 프레임이 다른 값을 읽을 수 있다.
const PRUNE_MARGIN_MS = 1000

// 멈춤 목록을 시간 순으로 훑는 상태. t는 이 상태가 맞는 실제 시각, lag는 그때 그림이 뒤처진 양,
// until은 그때 이미 걸려 있는 멈춤이 풀리는 시각이다.
const START = { t: -Infinity, lag: 0, until: -Infinity }

// 상태를 실제 시각 to까지 흘린다. 멈춤 구간에서는 시계가 서므로 lag가 실제 시간만큼 늘고, 그 뒤에는 따라잡느라
// (CATCH_UP_RATE - 1)씩 줄어 0에서 멈춘다(0 아래로 가면 시계가 실제를 앞지른다).
function advance(state, to) {
  if (to <= state.t) return state
  let { t, lag } = state
  if (t < state.until) {
    const end = Math.min(to, state.until)
    lag += end - t
    t = end
  }
  if (t < to) {
    lag = Math.max(0, lag - (CATCH_UP_RATE - 1) * (to - t))
    t = to
  }
  return { t, lag, until: state.until }
}

// 멈춤 하나를 더한다. 이미 멈춰 있는 중에 온 멈춤은 쌓지 않고 더 늦게 끝나는 쪽으로 합친다 — 광역 치명타는
// 같은 순간에 여러 건이라, 쌓으면 한 번 맞았는데 몇 배로 멈춘다.
function withStop(state, stop) {
  const s = advance(state, stop.at)
  // 목록이 시간 순이 아니어도 시계가 뒤로 가지 않게, 상태보다 이른 멈춤은 상태의 시각으로 끌어온다.
  const at = Math.max(stop.at, s.t)
  // 이 멈춤이 끝날 때의 lag(= 지금 lag + 멈춘 시간)가 상한을 넘지 않게 끝을 자른다.
  const end = Math.min(at + stop.duration, at + MAX_LAG_MS - s.lag)
  return { t: s.t, lag: s.lag, until: Math.max(s.until, end) }
}

// 실제 시각 realNow에서 그림이 읽는 시각. stops는 시간 순의 { at, duration }(실제 ms) 목록이다.
export function hitStopped(realNow, stops) {
  let state = START
  for (const stop of stops) {
    // 아직 오지 않은 멈춤은 지금 값에 닿지 않는다. 목록이 시간 순이라 뒤쪽도 마찬가지다.
    if (stop.at >= realNow) break
    state = withStop(state, stop)
  }
  return realNow - advance(state, realNow).lag
}

// 그림이 읽는 시각 하나로 합친 식. 넷이 똑같이 이것만 부르면 된다.
//
// 순서는 slowedNow(hitStopped(...))다. 반대(hitStopped(slowedNow(...)))로 하면 stops의 at(실제 시각)과
// duration이 이미 느려진 시계에 들어가서 단위가 섞인다. 이 순서에서는 hitStopped가 "실제 → 멈춤을 먹인 시계"로
// 바꾸고, 그 결과를 slowedNow가 느린 구간 안에서만 다시 늘린다. 둘 다 연속이고 뒤로 가지 않으므로 합쳐도 그렇다.
// 대가는 slowFrom(실제 시각)과 멈춘 시계를 비교하게 되는 것인데, 어긋남은 최대 MAX_LAG_MS라서 막타가 치명타면 그
// 길이만큼 멈춘 뒤에 슬로모션이 시작되는 정도다.
export function visualNow(realNow, slowFrom, stops) {
  return slowedNow(hitStopped(realNow, stops), slowFrom)
}

// 새 멈춤을 더한 목록에서, 다 갚아서 더는 값에 영향이 없는 앞쪽을 치운다. 목록이 짧게 유지된다.
// 치워도 되는 때: 그 멈춤까지의 lag가 다음 멈춤이 오기 전에 0이 되고(= 그 뒤로 시계가 실제와 같다), 그 시각이
// now보다 PRUNE_MARGIN_MS 이전일 때다.
export function pruneStops(stops, now) {
  let state = START
  let cut = 0
  stops.forEach((stop, i) => {
    state = withStop(state, stop)
    // 멈춤이 풀린 시점의 lag를 CATCH_UP_RATE로 갚는 데 드는 시간까지 더하면 완전히 따라잡은 시각이다.
    const lagWhenReleased = state.lag + Math.max(0, state.until - state.t)
    const settled = Math.max(state.t, state.until) + lagWhenReleased / (CATCH_UP_RATE - 1)
    const next = stops[i + 1]
    if (settled <= now - PRUNE_MARGIN_MS && (!next || settled <= next.at)) cut = i + 1
  })
  return cut === 0 ? stops : stops.slice(cut)
}

// seq가 afterSeq보다 큰 새 사건 중에 무거운 한 방이 있는가. 플레이어의 치명타와 Overhead Slam만 센다. 출혈은
// 저절로 새는 피해라 "맞혔다"가 아니고(크게 터져도 틱마다 멈추면 굼뜬 화면이 된다), 몬스터 쪽 피해는 건드리지
// 않는다. 한 틱에 여럿이어도 true 하나다 — 멈춤은 사건 수가 아니라 순간마다 한 번이다.
export function hasHeavyHit(events, afterSeq) {
  return events.some(
    (e) =>
      e.seq > afterSeq &&
      e.type === 'damage' &&
      e.source === 'player' &&
      e.ability !== 'bleed' &&
      (e.crit === true || e.ability === 'overheadSlam'),
  )
}
