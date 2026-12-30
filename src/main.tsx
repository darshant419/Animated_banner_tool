import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { initFirebase } from './services/firebase'
import { startSession } from './access/session'
import Konva from 'konva'
import { loadEditorWebFonts } from './utils/webFonts'

// Lazily initialize Firebase on app startup so the web channel transport
// isn't established at module load time (avoids AbortError from
// webchannel_blob_es2018.js when Firebase config is partially invalid).
initFirebase()

// Read the person signed in on this browser (PM tool login) and follow their
// member record; the access gate in App waits on it before any page mounts.
startSession()

// Load Google web fonts (Sofia Sans, Urbanist, Source Sans 3). Konva caches
// text measurements, so once the fonts arrive, re-measure and redraw every
// canvas Text node that may have been laid out with a fallback font.
loadEditorWebFonts(() => {
  Konva.stages.forEach((stage) => {
    stage.find('Text').forEach((node) => {
      ;(node as unknown as { _setTextData?: () => void })._setTextData?.()
    })
    stage.batchDraw()
  })
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
