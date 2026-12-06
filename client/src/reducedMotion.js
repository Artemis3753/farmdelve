// 사용자가 운영체제에서 "움직임 줄이기"를 켰는지 알려 준다. 타격 효과(히트스톱·밀림·흔들림·흰 번쩍임)가
// 각자 같은 질문을 하므로 한 곳에 모았다.
//
// window를 먼저 보는 이유: 시험은 브라우저 없이 node에서 돌아서 window가 없다. 그때는 "줄이지 않음"으로 본다.
export function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
