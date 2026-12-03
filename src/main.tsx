import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { initTapFeedback } from './utils/feedback'
import { initThemeFromStorage } from './utils/theme'
import { initLanguageFromStorage } from './i18n'

// 首帧同步初始化主题与语言，避免闪烁
initThemeFromStorage()
initLanguageFromStorage()

// 全局按钮点击反馈（震动 + 轻触音效，遵守设置中心开关）
initTapFeedback()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
