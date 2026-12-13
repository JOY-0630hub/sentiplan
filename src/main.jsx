import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import UIPreview from './UIPreview'
import '@fontsource/hahmlet/500.css'
import '@fontsource/hahmlet/600.css'
import '@fontsource/ibm-plex-sans-kr/400.css'
import '@fontsource/ibm-plex-sans-kr/500.css'
import '@fontsource/ibm-plex-sans-kr/600.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import './styles.css'
import './theme.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {new URLSearchParams(location.search).get('preview') === 'ui' ? <UIPreview /> : <App />}
  </StrictMode>,
)
