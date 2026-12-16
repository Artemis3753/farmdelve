import { useState } from 'react'

// 가리키는 대상 하나를 기억한다. 내용은 저장하지 않고 "무엇"만 저장해서, 부르는 쪽이 그릴 때마다 다시 계산한다 —
// 장착·제작으로 값이 바뀌어도 떠 있는 툴팁이 따라간다. rect는 상자를 놓을 자리다.
//
// mouseenter가 아니라 pointerenter인 이유: React는 disabled 버튼의 마우스 이벤트를 넘기지 않아서, 0개인 씨앗·음식
// 칸에 툴팁이 뜨지 않는다.
export function useHover() {
  const [hover, setHover] = useState(null)

  const bind = (what) => {
    const show = (event) => setHover({ what, rect: event.currentTarget.getBoundingClientRect() })
    const hide = () => setHover(null)
    return { onPointerEnter: show, onPointerLeave: hide, onFocus: show, onBlur: hide }
  }

  return [hover, bind]
}
