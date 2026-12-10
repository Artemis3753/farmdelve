// 시전 트래커(2026-12-10, J 결정). 방금 나간 스킬 5개를 아이콘만으로 보여 주고 오른쪽이 최신이다. 목록은 casts.js가
// 쌓고, 자리는 창 폭에 따라 game.css가 정한다.
import { SKILL_ICONS } from '../skills.js'

function CastTracker({ casts }) {
  return (
    <ul className="cast-tracker">
      {casts.map((cast) => (
        // key가 seq라서 목록이 밀려도 같은 시전은 같은 칸 요소로 남는다.
        <li key={cast.seq}>
          <img src={`/art/${SKILL_ICONS[cast.ability]}.png`} alt="" />
        </li>
      ))}
    </ul>
  )
}

export default CastTracker
