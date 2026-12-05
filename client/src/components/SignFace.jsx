// 간판 안의 내용(2026-12-05, 시안 E): 왼쪽 칸의 아이콘과 글자. 다가가면 아이콘 자리가 E 키로 바뀌어서
// 간판의 폭이 달라지지 않는다. 바깥 요소(span이냐 button이냐)와 자리는 부르는 쪽이 정하고, 모양은 game.css의 .sign이다.
function SignFace({ icon, showKey = false, children }) {
  return (
    <>
      {showKey
        ? <kbd className="main-key">E</kbd>
        : <img className="sign-icon" src={`/art/signs/icon-${icon}.png`} alt="" />}
      {children}
    </>
  )
}

export default SignFace
