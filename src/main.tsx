import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import React from 'react'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import { recordVisit } from './data/visitors'

// Counted here rather than in a component so it happens once per page load,
// on every route, and is not re-fired by StrictMode's double render.
recordVisit()

createRoot(document.getElementById('root')!).render(

  <BrowserRouter>
    <React.StrictMode>
      <App />
    </React.StrictMode>
  </BrowserRouter>

)
