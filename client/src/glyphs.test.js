import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// 화면 글자는 번들 글꼴(Galmuri11)이 가진 것만 쓴다. 없는 글자는 OS 글꼴이 대신 그리는데, Windows 10에는 🪙 같은
// 글자가 없어서 빈 네모로 나왔다(2026-12-10). 맥에서는 멀쩡해 보여서 눈으로는 못 거른다.
//
// ASCII와 한글(Galmuri11에 11,172자가 모두 있다) 밖의 글자는 아래 목록만 통과한다. 새 기호를 더할 때는 글꼴에 있는지
// 먼저 확인하고 여기에 적는다.
const ALLOWED = new Set(['—', '–', '×', '→'])

const SRC = new URL('./', import.meta.url)

// 주석은 화면에 나오지 않으므로 지우고 본다. "https://"의 //는 남긴다.
function withoutComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
}

function disallowed(source) {
  return [...withoutComments(source)].filter(
    (char) => char.codePointAt(0) > 126 && !/[가-힣]/.test(char) && !ALLOWED.has(char),
  )
}

const files = readdirSync(SRC, { recursive: true }).filter(
  (name) => /\.(js|jsx|css)$/.test(name) && !name.includes('.test.') && !name.startsWith('pixelfx'),
)

describe('on-screen characters', () => {
  it('GL1 uses only characters the bundled font can draw', () => {
    const found = [...files.map((name) => new URL(name, SRC)), new URL('../index.html', SRC)].flatMap((url) =>
      disallowed(readFileSync(url, 'utf8')).map(
        (char) => `${url.pathname.split('/client/')[1]}: ${char} U+${char.codePointAt(0).toString(16).toUpperCase()}`,
      ),
    )
    expect(found).toEqual([])
  })
})
