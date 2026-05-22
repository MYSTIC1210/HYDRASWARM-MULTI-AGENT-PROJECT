import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import HydraSwarm from '../HydraSwarm.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <HydraSwarm />
  </StrictMode>
)
