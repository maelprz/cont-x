import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import './index.css'
import { technicalLogs } from './services/supabaseClient'
import { useRouterLogic } from './router/routerLogic'
import { safeTechnicalCode, technicalLogFlushIntervalMs } from '../../../packages/shared/technicalEvents'

technicalLogs.start(() => useRouterLogic.getState().currentScreen)
useRouterLogic.subscribe((state, previous) => {
  if (state.currentScreen !== previous.currentScreen) {
    technicalLogs.record({ kind: 'navigation', operation: safeTechnicalCode(state.currentScreen), outcome: 'success' })
  }
})

let sendingNativeLogs = false
async function sendNativeLogs() {
  if (sendingNativeLogs || !navigator.onLine || !window.ipcRenderer?.listTechnicalEvents) return
  sendingNativeLogs = true
  try {
    const events = await window.ipcRenderer.listTechnicalEvents()
    if (events.length && await technicalLogs.upload(events)) {
      await window.ipcRenderer.acknowledgeTechnicalEvents(events.map(({ id }) => id))
    }
  } catch { /* The main process retains events for a later retry. */ }
  finally { sendingNativeLogs = false }
}

void sendNativeLogs()
window.addEventListener('online', () => void sendNativeLogs())
window.setInterval(() => void sendNativeLogs(), technicalLogFlushIntervalMs)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
