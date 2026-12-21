import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import { noteDatesPlugin } from './plugins/note-dates'
import { prerenderNotesPlugin } from './plugins/prerender-notes'
import { apiDevPlugin } from './plugins/api-dev'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // Regenerates src/generated/noteDates.json before the module graph resolves.
    noteDatesPlugin(),
    // Validates permalinks on start, and emits per-post HTML after the build.
    prerenderNotesPlugin(),
    // Serves /api/visitors in `vite dev`, which knows nothing about api/.
    apiDevPlugin(),
  ],
})
