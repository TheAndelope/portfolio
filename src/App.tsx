import { Routes, Route } from 'react-router-dom'
import Portfolio from "./pages/Home/Portfolio"

/**
 * One catch-all route on purpose.
 *
 * Portfolio owns every window's state, so if the matched <Route> ever changed
 * — e.g. '/' -> '/notes/...' across two sibling routes — react-router would
 * unmount and remount it, wiping the whole desktop on every permalink change.
 * Matching everything to the same element keeps it mounted, and gives us the
 * 404 fallback for free. Portfolio reads the path itself.
 */
function App() {
  return (
    <Routes>
      <Route path="*" element={<div className="font-sans"><Portfolio /></div>} />
    </Routes>
  )
}

export default App
