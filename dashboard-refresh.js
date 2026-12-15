import express from 'express'
import { readdir } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export function createDashboardRefresh({ caches = [], dist = new URL('./dist/', import.meta.url) } = {}) {
  const router = express.Router()
  router.post('/refresh', async (req, res) => {
    res.set('Cache-Control', 'no-store')
    let sameOrigin = false
    try { sameOrigin = new URL(req.get('Origin')).host === req.get('Host') } catch { /* Missing/invalid origin. */ }
    if (!sameOrigin || req.get('Sec-Fetch-Site') === 'cross-site' || req.get('X-2ez-refresh') !== '1') {
      return res.status(403).json({ error: 'Use the dashboard refresh button.' })
    }
    try {
      const root = dist instanceof URL ? dist : pathToFileURL(path.resolve(dist) + path.sep)
      const assets = []
      for (const directory of ['', 'assets/', 'fonts/']) {
        const entries = await readdir(new URL(directory, root), { withFileTypes: true }).catch(error => {
          if (error.code === 'ENOENT' && directory) return []
          throw error
        })
        for (const entry of entries) if (entry.isFile() && /\.(?:js|css|svg|png|jpe?g|webp|avif|ico|webmanifest|ttf|woff2?)$/i.test(entry.name)) {
          assets.push(`/${directory}${encodeURIComponent(entry.name)}`)
        }
      }
      await Promise.all(caches.map(clear => clear()))
      // Clear only HTTP/asset caches. Keep cookies, local storage and sessions.
      res.set('Clear-Site-Data', '"cache"').json({ ok: true, assets })
    } catch { res.status(503).json({ error: 'Could not refresh cached data. Please try again.' }) }
  })
  router.use((_req, res) => res.status(404).json({ error: 'Unsupported dashboard operation.' }))
  return router
}
