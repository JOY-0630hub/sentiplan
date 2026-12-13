import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import '@fontsource/gowun-batang/korean-400.css'
import '@fontsource/gowun-batang/korean-700.css'
import './styles.css'
import './fx.css'
import { applyFx, loadFx } from './lib/fx'

applyFx(loadFx())

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
