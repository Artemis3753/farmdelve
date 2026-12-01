import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { startAudio } from './audio.js'
import MuteButton from './components/MuteButton.jsx'

startAudio()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
    <MuteButton />
  </StrictMode>,
)
