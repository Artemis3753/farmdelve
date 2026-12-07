import { useEffect, useState } from 'react'
import { t } from '../i18n.js'

// 최고 단수 순위(2026-11-27 1단 최단 클리어로 시작, 2026-12-03 높은 단수가 위). 메인 화면과 클리어 화면 두 곳에
// 같은 컴포넌트를 둔다. 줄마다 그 사람의 최고 단수와 그 단수의 가장 빠른 시간이다.
//
// 데이터를 부모가 받아서 넘기지 않고 여기서 직접 부르는 이유: 두 화면 모두 "뜰 때 지금 순위를
// 보여 준다"가 전부라, 부모마다 같은 fetch를 적으면 같은 코드가 두 곳에 생긴다. 메인 화면은
// 돌아올 때마다 새로 그려지므로(App이 화면을 갈아끼운다) 방금 낸 기록도 따로 알리지 않아도 보인다.
//
// onNicknameSaved를 받았을 때만 이름 칸을 그린다. 이름을 정하는 곳은 클리어 화면 하나로
// 정했고(J 결정), 메인 화면은 보기만 한다.

// 109.48초 → '1:49.4'. 소수 한 자리까지 보여 주는 이유: 순위는 마이크로초로 갈리는데 화면이
// 초까지만 보이면 '1:49'와 '1:49'가 2위·3위로 나뉘어 이유가 안 보인다.
//
// 반올림이 아니라 내림이다. 59.96초를 반올림하면 '0:60.0'이 된다.
function formatClearTime(seconds) {
  const tenths = Math.floor(seconds * 10)
  const m = Math.floor(tenths / 600)
  const s = (tenths % 600) / 10
  return `${m}:${s.toFixed(1).padStart(4, '0')}`
}

// 서버의 reason을 화면 문구로. 규칙(2~16자, 허용 글자)을 문장으로 풀어 쓰지 않는다 —
// CLAUDE.md의 UI 문구 규칙이고, 규칙은 백로그에 있다.
const NICKNAME_ERRORS = {
  invalid_nickname: 'Invalid name',
  profane_nickname: 'Name not allowed',
}

function Leaderboard({ title, nickname, onNicknameSaved }) {
  // 응답 그대로({ top, you }). null이면 아직 응답 전이다.
  const [board, setBoard] = useState(null)
  const [loadError, setLoadError] = useState(null)

  // 이름을 저장하면 1씩 올린다. 아래 effect가 이 값에 걸려 있어서 순위를 다시 받는다 —
  // 바뀐 이름이 순위 줄에도 보여야 하기 때문이다.
  const [version, setVersion] = useState(0)

  useEffect(() => {
    // 응답이 오기 전에 화면을 떠나거나 version이 또 바뀌면, 늦게 온 옛 응답이 새 것을 덮어쓸 수
    // 있다. 정리 함수가 이 깃발을 내려서 옛 응답을 버린다.
    let ignore = false

    async function load() {
      try {
        const res = await fetch('/api/leaderboard')
        const data = await res.json()
        if (ignore) return
        if (!res.ok) {
          setLoadError(t('Rejected: {reason}', { reason: data.reason }))
          return
        }
        setBoard(data)
        setLoadError(null)
      } catch (err) {
        if (!ignore) setLoadError(t('Request failed: {message}', { message: err.message }))
      }
    }

    load()
    return () => {
      ignore = true
    }
  }, [version])

  // 내가 Top 10 안에 있으면 그 줄이 강조되므로 아래에 따로 그리지 않는다. 서버의 you는 기록이
  // 있으면 언제나 오므로(leaderboard.ts), 따로 그릴지는 여기서 isYou로 정한다.
  const showYouBelow = board && board.you && !board.top.some((row) => row.isYou)

  return (
    <section className="leaderboard">
      {/* 홈에서는 기념비 이름표가 제목이라 넘기지 않는다. */}
      {title && <h2>{title}</h2>}

      {loadError && <p className="hint">{loadError}</p>}
      {board && board.top.length === 0 && <p className="hint">{t('No clears yet')}</p>}

      {board && board.top.length > 0 && (
        <ol className="leaderboard-list">
          {board.top.map((row, index) => (
            // 같은 순위가 둘일 수 있어서(RANK) 순위만으로는 key가 겹친다. 이름도 중복을 허용했으므로
            // 순위+이름도 겹칠 수 있다. 목록은 통째로 새로 받고 줄을 끼우거나 옮기지 않으므로 순서
            // 번호(index)를 key로 써도 잘못 재사용될 일이 없다. 줄에 입력칸 같은 자기 상태가 없는 것도
            // index key가 안전한 이유다.
            <li key={index} className={row.isYou ? 'leaderboard-you' : undefined}>
              <span className="leaderboard-rank">#{row.rank}</span>
              {/* 이름과 (You)를 따로 감싸는 이유: 한 덩어리면 칸이 좁을 때 말줄임이 끝에서부터 먹어서 (You)가
                  먼저 사라진다. 이름만 줄어들게 해서 (You)는 언제나 보이게 한다 — 색만으로 '나'를 가리지 않는다. */}
              <span className="leaderboard-name">
                <span className="leaderboard-name-text">{row.name}</span>
                {row.isYou && <span className="leaderboard-you-tag">{t('(You)')}</span>}
              </span>
              <span className="leaderboard-tier">{t('T{n}', { n: row.bestTier })}</span>
              <span className="leaderboard-time">{formatClearTime(row.seconds)}</span>
            </li>
          ))}
        </ol>
      )}

      {showYouBelow && (
        <ol className="leaderboard-list leaderboard-below">
          <li className="leaderboard-you">
            <span className="leaderboard-rank">#{board.you.rank}</span>
            <span className="leaderboard-name">{t('You')}</span>
            <span className="leaderboard-tier">{t('T{n}', { n: board.you.bestTier })}</span>
            <span className="leaderboard-time">{formatClearTime(board.you.seconds)}</span>
          </li>
        </ol>
      )}

      {onNicknameSaved && (
        <NicknameForm
          nickname={nickname}
          onSaved={(saved) => {
            onNicknameSaved(saved)
            setVersion((v) => v + 1)
          }}
        />
      )}
    </section>
  )
}

// 이름 칸과 Save. 진짜 검사는 서버가 한다 — 여기의 maxLength는 16자를 넘게 치지 못하게 하는
// 편의일 뿐이고, 글자 규칙은 일부러 따라 적지 않는다. 적으면 규칙이 서버·DB·화면 세 곳이 된다.
function NicknameForm({ nickname, onSaved }) {
  const [draft, setDraft] = useState(nickname ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  // form의 submit으로 받는 이유: 칸에서 Enter를 눌러도 저장된다. preventDefault는 브라우저가
  // 페이지를 새로 고치는 기본 동작(옛날식 폼 전송)을 막는다.
  async function handleSubmit(event) {
    event.preventDefault()
    setSaving(true)
    setError(null)

    try {
      const res = await fetch('/api/player/nickname', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: draft }),
      })
      const data = await res.json()

      if (!res.ok) {
        setError(NICKNAME_ERRORS[data.reason] ? t(NICKNAME_ERRORS[data.reason]) : t('Rejected: {reason}', { reason: data.reason }))
        return
      }

      // 서버가 공백을 정리한 값으로 칸을 맞춘다. ' Bob '을 보냈으면 칸에도 'Bob'이 남아야
      // 순위 줄과 같다.
      setDraft(data.nickname)
      onSaved(data.nickname)
    } catch (err) {
      setError(t('Request failed: {message}', { message: err.message }))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="nickname-form" onSubmit={handleSubmit}>
      <input
        type="text"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        maxLength={16}
        placeholder={t('Name')}
        aria-label={t('Name')}
      />
      {/* 지금 이름과 같으면 보낼 것이 없다. 공백만 다른 경우는 서버에 맡긴다. */}
      <button type="submit" disabled={saving || draft === (nickname ?? '')}>{t('Save')}</button>
      {error && <span className="overtime">{error}</span>}
    </form>
  )
}

export default Leaderboard
