import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import { captureTelegramMiniAppLaunch } from '@/lib/crmMiniApp'
import '@/index.css'

captureTelegramMiniAppLaunch()

ReactDOM.createRoot(document.getElementById('root')).render(
  <App />
)
