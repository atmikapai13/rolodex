import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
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

// Build only: writes sw.js, the service worker that keeps the site's files on the device so it opens
// with no internet. It lists this build's files, so each deploy replaces the last one's.
const offline = () => ({
  name: 'offline',
  apply: 'build',
  generateBundle(_, bundle) {
    const files = ['./', 'favicon.svg', 'apple-touch-icon.png', ...Object.keys(bundle).filter((f) => f !== 'index.html')]
    const code = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8')
    // the icons keep their names when redrawn, so what's in them counts too
    const icons = ['favicon.svg', 'apple-touch-icon.png'].map((f) => readFileSync(new URL(`./public/${f}`, import.meta.url)))
    const version = createHash('sha256').update(files.join() + code).update(Buffer.concat(icons)).digest('hex').slice(0, 8)
    const source = code
      .replace('__VERSION__', version)
      .replace('__FILES__', JSON.stringify(files))
    this.emitFile({ type: 'asset', fileName: 'sw.js', source })
  },
})

// https://vite.dev/config/
// VITE_BASE is set by the GitHub Pages workflow (e.g. "/rolodex/"); locally it's "/".
export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  plugins: [react(), devLog(), offline()],
})
