// 한 칸에 선 몬스터들. 2026-11-30부터 여러 마리가 한 칸에 겹칠 수 있어서, 몸(이름 첫 글자)은 옆으로
// 조금씩 비켜 세우고 체력 막대는 위로 쌓는다(WoW Plater의 이름표 쌓기와 같은 방식).
//
// 누가 대상인지, 고르면 무슨 일이 일어나는지는 규칙서가 정한다. 여기는 id를 onSelect로 알리기만 한다.

// 몸 사이의 간격(px). 글자 하나가 8px쯤이라 10이면 서로 닿지 않는다.
const BODY_STEP = 10

// 맨 왼쪽 몸과 맨 오른쪽 몸의 최대 거리(px). 48px 칸에서 글자 폭을 빼면 양옆에 조금 남는 값이다. 많이
// 겹치면 간격을 좁혀서 이 안에 다 세운다 — 칸 밖으로 나가면 옆 칸의 몬스터와 섞여 보인다.
const BODY_SPREAD = 36

// 막대 한 줄의 높이(px). 막대 8px에 대상 테두리가 들어갈 틈 2px을 더했다.
const BAR_STEP = 10

// 막대 줄 0의 위치(px). game.css의 .mini-hp와 같은 자리라, 한 마리면 막대가 늘 있던 곳에 있다.
const BAR_TOP = 2

// 체력 → 막대가 찰 비율(0~100%). 최대치는 부르는 쪽이 넘긴다 — 몬스터는 템플릿, 플레이어는 상태에
// 있어서 사는 곳이 다르다. 0과 100 사이로 자르는 것은 규칙이 바뀌어 체력이 잠깐 음수나 최대치를
// 넘더라도 막대가 틀 밖으로 삐져나가지 않게 하려는 안전장치다.
function hpPercent(hp, max) {
  return Math.min(100, Math.max(0, (hp / max) * 100))
}

// 칸 위쪽의 작은 체력 막대. 바탕(빈 막대)을 깔고 그 위에 빨간 막대를 비율만큼만 보이게 잘라 얹는다.
// 빨간 막대를 줄여 그리지 않고 "잘라서" 보이는 폭만 바꾸는 이유: 그림을 가로로 눌러 버리면 픽셀이
// 정수배가 아니게 되어 뭉개지고, 오른쪽 끝의 테두리 픽셀까지 같이 줄어든다. 잘라 내면 그림은 늘 같은
// 2배 크기 그대로이고 끝만 가려진다. 크기와 그림은 game.css가 맡고, 여기는 비율만 넘긴다.
//
// 나머지 속성(onClick·style·title)은 몬스터 막대만 쓴다. 플레이어 막대는 누를 일이 없다.
export function MiniHpBar({ hp, max, className = '', ...rest }) {
  return (
    <div className={`mini-hp ${className}`} {...rest}>
      <div className="mini-hp-fill" style={{ width: `${hpPercent(hp, max)}%` }} />
    </div>
  )
}

// i번째 몸의 가로 이동(px). 순번으로만 정해서 같은 칸에 같은 몬스터가 있으면 늘 같은 자리다. 한 마리면
// 0이라 칸 한가운데다. 정수로 맞추는 것은 글자가 소수 픽셀에 걸려 흐려지지 않게 하려는 것이다.
function bodyOffset(i, count) {
  if (count === 1) return 0
  const step = Math.min(BODY_STEP, Math.floor(BODY_SPREAD / (count - 1)))
  return Math.round((i - (count - 1) / 2) * step)
}

// monsters는 규칙서의 배열에서 이 칸만 거른 것이라 id 순서다. 그래서 막대 순서가 틱마다 바뀌지 않는다.
// withPlayer는 플레이어도 이 칸에 서 있는가다.
function MonsterStack({ monsters, templateOf, targetId, withPlayer, onSelect }) {
  const stacked = monsters.length > 1

  // 몸과 막대를 누르면 그 몬스터만 고른다. 위로 올려 보내면(bubble) 한 마리일 때 칸의 onClick이 같은
  // 몬스터를 한 번 더 골라서, 고르자마자 해제된다.
  function select(event, monster) {
    event.stopPropagation()
    onSelect(monster.id)
  }

  return (
    <>
      <div className={withPlayer ? 'monster-bodies monster-bodies-shared' : 'monster-bodies'}>
        {monsters.map((m, i) => (
          // 몬스터 아이콘은 아직 없다. 이름 첫 글자(F·T·B·S)로 구분한다.
          <span
            key={m.id}
            title={templateOf(m).name}
            className={stacked || withPlayer ? 'monster-body monster-body-crowded' : 'monster-body'}
            style={{ left: `${bodyOffset(i, monsters.length)}px` }}
            onClick={(event) => select(event, m)}
          >
            {templateOf(m).name[0]}
          </span>
        ))}
      </div>

      {/* 체력 막대는 대상으로 고른 몬스터만이 아니라 모두에게 단다 — 헤더의 Target 줄은 한 마리만 보여
          주므로, 범위 스킬로 여럿을 때릴 때 누가 먼저 쓰러질지는 막대로만 보인다. 최대치는 상태에 없고
          템플릿에 있다(상태의 hp는 지금 남은 값). */}
      {monsters.map((m, i) => {
        // 플레이어와 같은 칸이면 맨 아랫줄은 플레이어 막대의 자리라, 한 줄 위에서 시작한다.
        const row = withPlayer ? i + 1 : i
        let className = 'monster-bar'
        // 한 마리면 칸의 테두리(.tile-target)와 점(.tile-bleed)이 이미 누구인지 말해 준다. 여럿이면 칸
        // 표시만으로는 그중 누구인지 알 수 없어서 막대마다 단다.
        if (stacked && m.id === targetId) className += ' monster-bar-target'
        if (stacked && m.bleed !== null) className += ' monster-bar-bleed'
        return (
          <MiniHpBar
            key={m.id}
            hp={m.hp}
            max={templateOf(m).hp}
            className={className}
            style={{ top: `${BAR_TOP - row * BAR_STEP}px` }}
            title={templateOf(m).name}
            onClick={(event) => select(event, m)}
          />
        )
      })}
    </>
  )
}

export default MonsterStack
