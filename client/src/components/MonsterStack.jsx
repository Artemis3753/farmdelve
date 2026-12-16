// 한 칸에 선 몬스터들의 클릭 영역과 체력 막대. 2026-11-30부터 여러 마리가 한 칸에 겹칠 수 있어서, 몸은 옆으로
// 조금씩 비켜 세우고 체력 막대는 위로 쌓는다(WoW Plater의 이름표 쌓기와 같은 방식). 몸의 그림은 여기가
// 아니라 SpriteLayer의 canvas가 그리고, 여기는 그 위에 투명한 클릭 영역을 깐다 — canvas는 클릭을 통과시킨다.
//
// 누가 대상인지, 고르면 무슨 일이 일어나는지는 규칙서가 정한다. 여기는 id를 onSelect로 알리기만 한다.

import { bodyOffset, HERO_RISE } from '../sprites.js'
import { bleedRatio } from '../skills.js'
import { t } from '../i18n.js'
import { VOLLEY_DURATION_TICKS } from '../combat/rules.js'

// 막대 줄 사이의 틈(px). 대상 테두리가 들어갈 자리다.
const BAR_GAP = 2

// 막대의 두께(아트 픽셀). 막대는 몸보다 한 배 작게 그린다(game.css의 .mini-hp).
const BAR_HEIGHT = 4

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
// 크기 그대로이고 끝만 가려진다. 크기와 그림은 game.css가 맡고, 여기는 비율만 넘긴다.
//
// 나머지 속성(onClick·style·title)은 몬스터 막대만 쓴다. 플레이어 막대는 누를 일이 없다. data-body는 누구의
// 막대인지이고, useMotions가 이걸 보고 미끄러지는 몸을 따라 막대를 민다(클릭 영역도 같다).
export function MiniHpBar({ hp, max, className = '', children, ...rest }) {
  return (
    <div className={`mini-hp ${className}`} {...rest}>
      <div className="mini-hp-fill" style={{ width: `${hpPercent(hp, max)}%` }} />
      {children}
    </div>
  )
}

// monsters는 규칙서의 배열에서 이 칸만 거른 것이라 id 순서다. 그래서 막대 순서가 틱마다 바뀌지 않는다.
// tick은 출혈이 얼마나 남았는지 셈하는 지금 시각이다. withPlayer는 플레이어도 이 칸에 서 있는가, scale은 배율, roomAbove는 이 칸 위로 화면 끝까지 남은 길이(px)다.
function MonsterStack({ monsters, templateOf, targetId, stoppedIds, tick, withPlayer, scale, roomAbove, onSelect }) {
  const stacked = monsters.length > 1
  const barStep = BAR_HEIGHT * (scale - 1) + BAR_GAP

  // 플레이어와 같은 칸이면 플레이어 막대(머리 높이)보다 한 줄 위에서 시작한다.
  const firstBar = withPlayer ? BAR_TOP - HERO_RISE * scale - barStep : BAR_TOP
  // 지도 바로 위가 화면 끝이라 맨 윗줄에서 높이 쌓이면 잘린다. 넘치는 만큼 통째로 내린다.
  const lowered = Math.max(0, -roomAbove - (firstBar - (monsters.length - 1) * barStep))

  // 몸과 막대를 누르면 그 몬스터만 고른다. 위로 올려 보내면(bubble) 한 마리일 때 칸의 onClick이 같은
  // 몬스터를 한 번 더 골라서, 고르자마자 해제된다.
  function select(event, monster) {
    event.stopPropagation()
    onSelect(monster.id)
  }

  // 보스는 세 칸짜리 클릭 영역 하나만 둔다. 체력은 화면 위의 큰 막대(Dungeon.jsx)가 보여 주고, 대상 표시도 칸마다가
  // 아니라 몸 둘레에 한 번 두른다.
  const boss = monsters.find((m) => m.reach)
  if (boss) {
    return (
      <div className="monster-bodies">
        <span
          data-body={boss.id}
          title={t(templateOf(boss).name)}
          className={boss.id === targetId ? 'monster-body monster-body-boss tile-target' : 'monster-body monster-body-boss'}
          style={{ '--body-tiles': boss.reach * 2 + 1 }}
          onClick={(event) => select(event, boss)}
        />
      </div>
    )
  }

  return (
    <>
      <div className="monster-bodies">
        {monsters.map((m, i) => (
          <span
            key={m.id}
            data-body={m.id}
            title={t(templateOf(m).name)}
            className={stacked ? 'monster-body monster-body-crowded' : 'monster-body'}
            style={{ left: `${bodyOffset(i, monsters.length, scale)}px` }}
            onClick={(event) => select(event, m)}
          />
        ))}
      </div>

      {/* 체력 막대는 대상으로 고른 몬스터만이 아니라 모두에게 단다 — 아래의 대상 막대는 한 마리만 보여
          주므로, 범위 스킬로 여럿을 때릴 때 누가 먼저 쓰러질지는 막대로만 보인다. 최대치는 상태에 없고
          템플릿에 있다(상태의 hp는 지금 남은 값). */}
      {monsters.map((m, i) => {
        let className = 'monster-bar'
        // 한 마리면 칸의 테두리(.tile-target)가 이미 누구인지 말해 주지만, 여럿이면 칸 표시만으로는 그중 누구인지
        // 알 수 없어서 막대마다 단다.
        if (stacked && m.id === targetId) className += ' monster-bar-target'
        const stopped = !m.volley && stoppedIds.has(m.id)
        if (m.volley || stopped) className += ' monster-bar-casting'
        return (
          <MiniHpBar
            key={m.id}
            data-body={m.id}
            hp={m.hp}
            max={m.maxHp}
            className={className}
            style={{ top: `${firstBar + lowered - i * barStep}px` }}
            title={t(templateOf(m).name)}
            onClick={(event) => select(event, m)}
          >
            {/* 출혈 남은 시간은 출혈이 걸린 모두에게 줄로 보여 준다(2026-12-06 J). Whirling Slash가 범위 안 전원에게 걸어서
                누가 걸렸는지 알아야 하기 때문이다. 처음에는 칸 구석의 점과 숫자였는데 몬스터 그림 밑에 깔려 보이지
                않았고, 막대 밑 줄도 몬스터 머리에 겹쳐 안 보여서 막대 위 허공으로 올렸다. */}
            {m.bleed !== null && <span className="bleed-gauge" style={{ '--left': bleedRatio(tick, m.bleed.endTick) }} />}
            {/* 원거리 몬스터만 volley를 가진다. 남은 연사 시간만큼 줄어든다. */}
            {m.volley && (
              <span
                className="cast-gauge cast-gauge-channel"
                style={{ width: `${hpPercent(m.volley.endTick - tick, VOLLEY_DURATION_TICKS)}%` }}
              />
            )}
            {/* 끊긴 시전 막대는 초록으로 가득 채워 잠깐 남긴다. 글자는 6px 막대에 안 들어가서 위에 띄운다. */}
            {stopped && (
              <>
                <span className="cast-gauge cast-gauge-stopped" />
                <span className="cast-stopped-text">{t('Interrupted!')}</span>
              </>
            )}
          </MiniHpBar>
        )
      })}
    </>
  )
}

export default MonsterStack
