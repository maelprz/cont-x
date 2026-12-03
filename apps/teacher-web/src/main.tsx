import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css' // imports Tailwind + your dreamybender CSS variables
import App from './App.tsx'
import { technicalLogs } from './services/supabaseClient'
import { useRouterLogic } from './router/routerLogic'
import { safeTechnicalCode } from '../../../packages/shared/technicalEvents'

technicalLogs.start(() => useRouterLogic.getState().currentScreen)
useRouterLogic.subscribe((state, previous) => {
  if (state.currentScreen !== previous.currentScreen) {
    technicalLogs.record({ kind: 'navigation', operation: safeTechnicalCode(state.currentScreen), outcome: 'success' })
  }
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
