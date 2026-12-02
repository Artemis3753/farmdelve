// 방 그림 위에 겹치는, 계속 도는 덮개(마을 물결·등불, 단수 방 등불, 화덕 불씨, 온실 먼지 빛줄기).
// 시트와 좌표는 그림 생성기가 같이 뽑는다 — 마을은 mockups/gfx/home-a/effects.mjs, 나머지는 mockups/gfx/fx/fx.mjs.
// 그림을 고쳐도 좌표가 따라오게 하려는 것이다.
//
// 넘기기는 CSS가 한다(game.css의 loop-effect). 걸음처럼 게임 상태에 묶인 것이 아니라 계속 도는 장식이라
// JS 루프를 둘 이유가 없다.

// effects는 화면별 JSON({ 이름: { sheet, width, height, frames, seconds, spots } }), folder는 시트가 있는
// /art 아래 폴더 이름이다. 좌표는 화면마다 기준 그림이 다르다(마을 = Village.png, 단수 방 = Hall.png,
// 대장간·온실 = 360×200 창). left·top은 그 기준 그림의 왼쪽 위가 부모 안에서 놓인 자리(px)다.
function LoopEffects({ effects, folder, left, top, scale }) {
  return (
    <div className="loop-effects" style={{ left, top }}>
      {Object.entries(effects).map(([name, effect]) =>
        effect.spots.map((spot, index) => (
          <div
            key={`${name}-${index}`}
            className="loop-effect"
            style={{
              left: spot.x * scale,
              top: spot.y * scale,
              width: effect.width * scale,
              height: effect.height * scale,
              backgroundImage: `url(/art/${folder}/${effect.sheet})`,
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

export default LoopEffects
