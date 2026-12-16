// 조작 가이드(2026-12-06 J 요청)의 글자와 "처음 봤는가" 기록. 컴포넌트 파일에서 내보내면 lint(react-refresh/
// only-export-components)에 걸려서 skills.js처럼 따로 둔다.

// 가이드 한 줄 = [하는 일, 누르는 것]. 화면은 문장이 아니라 라벨만 쓴다(CLAUDE.md UI text) — 규칙 설명은 README로 간다.
// 키 이름은 실제 입력 표(moveKeys.js KEY_DIRECTIONS, Dungeon.jsx KEY_SKILLS)와 어긋나면 안 된다. 바꿀 때 같이 본다.
export const CONTROLS = [
  ['Move', 'WASD / Arrows'],
  ['Target', 'Tab / Click'],
  ['Skills', '1 2 3 4 Q E F C'],
  ['Interact', 'E'],
  ['Menu', 'Esc'],
  ['Reset', 'R (Training)'],
]

const SEEN_KEY = 'farmdelve.controlsSeen'

// 저장소가 막힌 브라우저에서는 읽기·쓰기가 둘 다 실패한다. 그때도 단수 방에 올 때마다 창이 다시 뜨면 안 되므로
// 이번 방문 동안은 메모리에 따로 기억한다(audio.js의 음소거 설정과 같은 이유로 오류는 삼킨다).
let seenThisVisit = false

export function hasSeenControls() {
  if (seenThisVisit) return true
  try {
    return localStorage.getItem(SEEN_KEY) === '1'
  } catch {
    return false
  }
}

export function markControlsSeen() {
  seenThisVisit = true
  try {
    localStorage.setItem(SEEN_KEY, '1')
  } catch {
    // 저장이 막혀 있으면 이번 방문에만 적용된다.
  }
}
