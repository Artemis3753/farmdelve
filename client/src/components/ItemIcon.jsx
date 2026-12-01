// 픽셀로 그린 물건 그림. 다시 그린 화면만 쓰고, 나머지 화면은 아직 Icon.jsx(SVG)를 쓴다.
//
// 장비는 칸 이름, 재료는 DB의 name이 열쇠다. 표에 없는 재료(작물·씨앗)는 그 화면을 다시 그릴 때 늘린다.
const FILES = {
  weapon: 'weapon',
  head: 'head',
  chest: 'chest',
  legs: 'legs',
  feet: 'feet',
  'Seed Crest': 'seedCrest',
  'Sprout Crest': 'sproutCrest',
  'Harvest Crest': 'harvestCrest',
  'Refined Ironroot': 'refined',
}

/**
 * @param {string} of  FILES의 키.
 * @param {boolean} big  32×32 그림. 장비 다섯 개에만 있다.
 */
export default function ItemIcon({ of, big = false, className, style }) {
  const file = FILES[of]
  if (!file) {
    // 조용히 깨진 그림이 되는 대신 빠뜨린 자리를 알린다(Icon.jsx와 같은 규칙).
    console.warn(`ItemIcon: "${of}" is not in the table`)
    return null
  }
  return (
    <img
      className={className}
      style={style}
      src={`/art/items/${file}${big ? '-big' : ''}.png`}
      alt=""
      draggable="false"
    />
  )
}
