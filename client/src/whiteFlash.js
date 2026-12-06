// 이펙트 원본(pixelfx 모듈)을 "처음 잠깐은 순백, 그다음부터 제 색"으로 바꿔 주는 감싸개. canvas도 React도 모르는
// 순수 함수라 node에서 바로 시험할 수 있다.
//
// 왜 감싸개인가: pixelfx의 팔레트는 create 때 한 번 정해지고, 호는 그 팔레트의 여러 칸(테두리 흰색 → 몸통 → 꼬리)에
// 나뉘어 칠해진다. 그래서 "첫 두 프레임은 통째로 하얗다"를 원본 안에서 하려면 원본을 고쳐야 한다. 대신 같은 시드로
// 같은 이펙트를 하나 더 만든다 — 하나는 팔레트가 전부 흰색이고, 둘을 같이 돌려 두면 모양과 위치가 프레임 단위로
// 똑같아서 그리는 쪽만 갈아 끼우면 된다. 원본 라이브러리는 한 줄도 건드리지 않는다.

import { prefersReducedMotion } from './reducedMotion.js'

// 순백으로 그리는 시간(초). 원본 호가 휘둘러지는 시간(sweep 0.06초)과 같다 — 날이 지나가는 동안은 하얗고, 호가 멈춰
// 꼬리를 끌기 시작할 때 색이 돈다. 60fps 화면에서 약 3~4프레임, 원본의 30fps 기준으로는 2프레임이다.
export const WHITE_SECONDS = 0.06

const WHITE = '#ffffff'

// mod: { meta, create } 모양의 이펙트 모듈. 같은 모양의 모듈을 돌려준다(createFx에 그대로 넘기면 된다).
export function whiteFirst(mod) {
  return {
    meta: mod.meta,
    create(o) {
      const colored = mod.create(o)
      // 길이를 맞춰 둔다: createFx가 이미 원본 팔레트 길이에 맞춰 놓은 값이라, 흰색 팔레트도 같은 길이여야 색 칸을 세는
      // 원본 코드가 어긋나지 않는다.
      const white = mod.create({ ...o, palette: o.palette.map(() => WHITE) })
      return {
        // 둘을 같이 돌려야 입자(불똥)의 난수 순서가 같아서, 갈아 끼우는 순간 모양이 튀지 않는다.
        update(dt, opts) {
          colored.update?.(dt, opts)
          white.update?.(dt, opts)
        },
        draw(p, t, opts) {
          // 움직임을 줄이는 설정이면 순백 번쩍임을 건너뛰고 처음부터 제 색으로 그린다.
          const shown = t < WHITE_SECONDS && !prefersReducedMotion() ? white : colored
          shown.draw(p, t, opts)
        },
      }
    },
  }
}
