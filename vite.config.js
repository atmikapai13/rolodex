import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Dev only: the browser posts log lines to /__log and they show up in the `npm run dev` terminal.
const devLog = () => ({
  name: 'dev-log',
  configureServer(server) {
    server.middlewares.use('/__log', (req, res) => {
      let data = ''
      req.on('data', (chunk) => (data += chunk))
      req.on('end', () => {
        try {
          const { level, message, details } = JSON.parse(data)
          const line = `[browser ${level}] ${message}${details ? ' ' + JSON.stringify(details) : ''}`
          level === 'error' ? server.config.logger.error(line) : server.config.logger.info(line)
        } catch {
          /* ignore malformed log lines */
        }
        res.statusCode = 204
        res.end()
      })
    })
  },
})

// https://vite.dev/config/
// VITE_BASE is set by the GitHub Pages workflow (e.g. "/rolodex/"); locally it's "/".
export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  plugins: [react(), devLog()],
})
