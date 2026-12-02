// 화면이 바뀔 때 덮는 검은 종이. 가운데 뚫린 동그란 구멍이 닫혔다가(옛 화면) 다시 열린다(새 화면).
//
// 구멍은 검은 그림자(box-shadow)를 아주 넓게 두른 투명한 원이다. 원 안은 비어 있어 아래 화면이 보이고, 그림자가
// 원 밖을 전부 덮는다. 원을 줄이면 구멍이 닫힌다.
//
// 크기는 transform: scale이 아니라 width·height로 줄인다. scale은 그림자까지 같이 줄여서, 원이 작아지면
// 그림자도 작아져 화면 가장자리가 드러난다.
export const IRIS_CLOSE_MS = 200
export const IRIS_OPEN_MS = 250

// phase: null(아무것도 안 그림) / 'closing' / 'opening'.
//
// 종이 자체가 화면 전체를 덮으므로 전환 중에는 클릭이 아래 화면에 닿지 않는다. 닫히는 동안 버튼을 한 번 더
// 눌러 엉뚱한 화면으로 가는 일을 막으려는 것이다.
function DoorIris({ phase }) {
  if (!phase) return null

  const ms = phase === 'closing' ? IRIS_CLOSE_MS : IRIS_OPEN_MS

  return (
    <div className="door-iris">
      {/* key가 phase라 닫힘에서 열림으로 넘어갈 때 새 요소가 되고, 그래서 애니메이션이 처음부터 다시 돈다. */}
      <div key={phase} className={`door-iris-hole door-iris-${phase}`} style={{ animationDuration: `${ms}ms` }} />
    </div>
  )
}

export default DoorIris
