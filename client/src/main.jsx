import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { startAudio } from './audio.js'
import SoundControl from './components/SoundControl.jsx'
import { LANG } from './i18n.js'

startAudio()
// index.html에는 en이 적혀 있다. 한국어판이면 바꿔서 브라우저가 한글로 다루게 한다.
document.documentElement.lang = LANG

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
    <SoundControl />
  </StrictMode>,
)
