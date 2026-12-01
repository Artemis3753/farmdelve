import { useEffect, useState } from 'react'
import { fitScale } from './scale.js'

function windowSize() {
  return { width: window.innerWidth, height: window.innerHeight }
}

// 창 크기와, 그 창에 맞는 배율. 창이 바뀌면 다시 잰다. art는 그림의 원래 크기(아트 px), reservedHeight는
// 그림 말고 세로로 쓰는 자리(px)다.
export function useScale(art, reservedHeight = 0) {
  const [size, setSize] = useState(windowSize)

  useEffect(() => {
    const measure = () => setSize(windowSize())
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  const scale = fitScale({ width: size.width, height: size.height - reservedHeight }, art)
  return { ...size, scale }
}
