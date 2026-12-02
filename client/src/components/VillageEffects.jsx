import EFFECTS from '../villageEffects.json'

// 홈 마을 그림 위에 겹치는 움직이는 덮개(물결·화덕 불·등불·연기·낙엽). 시트와 좌표는 그림 생성기
// (mockups/gfx/home-a/effects.mjs)가 같이 뽑는다 — 그림을 고쳐도 좌표가 따라오게 하려는 것이다.
//
// 넘기기는 CSS가 한다(home.css의 village-effect). 걸음처럼 게임 상태에 묶인 것이 아니라 계속 도는 장식이라
// JS 루프를 둘 이유가 없다.

// 좌표는 마을 그림(Village.png)의 픽셀 기준이다. left·top은 그 그림의 왼쪽 위가 화면에서 놓인 자리(px).
function VillageEffects({ left, top, scale }) {
  return (
    <div className="village-effects" style={{ left, top }}>
      {Object.entries(EFFECTS).map(([name, effect]) =>
        effect.spots.map((spot, index) => (
          <div
            key={`${name}-${index}`}
            className="village-effect"
            style={{
              left: spot.x * scale,
              top: spot.y * scale,
              width: effect.width * scale,
              height: effect.height * scale,
              backgroundImage: `url(/art/village/${effect.sheet})`,
              backgroundSize: `${effect.width * effect.frames * scale}px ${effect.height * scale}px`,
              // 시트 전체 폭만큼 밀면 한 바퀴다. steps(frames)가 그 사이를 칸 단위로 끊는다.
              '--sheet-width': `${effect.width * effect.frames * scale}px`,
              animationDuration: `${effect.seconds}s`,
              animationTimingFunction: `steps(${effect.frames})`,
              // 음수라서 기다리지 않고 바퀴의 중간부터 시작한다. 같은 시트를 쓰는 등불들이 같이 깜빡이지 않는다.
              animationDelay: `${spot.delay}s`,
            }}
          />
        )),
      )}
    </div>
  )
}

export default VillageEffects
