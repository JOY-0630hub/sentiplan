import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import '@fontsource/gowun-batang/korean-400.css'
import '@fontsource/gowun-batang/korean-700.css'
import '@fontsource/gowun-dodum/korean-400.css'
import '@fontsource-variable/hahmlet/index.css'
import './styles.css'
import './fonts.css'
import './fx.css'
import { applyFx, loadFx } from './lib/fx'

applyFx(loadFx())
const font = new URLSearchParams(location.search).get('font')
if (font) document.documentElement.dataset.font = font

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
