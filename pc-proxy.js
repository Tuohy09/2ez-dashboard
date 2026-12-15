import express from 'express'
import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import path from 'node:path'
import { WebSocket, WebSocketServer } from 'ws'

const COOKIE = 'twoez_pc_session'
const TTL = 400 * 24 * 60 * 60 * 1000
const fields = {
  'GET /session': [], 'POST /login': ['password'], 'POST /logout': [],
  'GET /status': [], 'GET /activity': [], 'GET /config': [],
  'PUT /config': ['name', 'host', 'port', 'username', 'mac', 'broadcast', 'fingerprint'],
  'POST /test': [], 'POST /upsnap/connect': ['identity', 'password'],
  'POST /upsnap/test': [], 'POST /upsnap/disconnect': [],
  ...Object.fromEntries(['wake', 'suspend', 'restart', 'shutdown'].map(action => [`POST /actions/${action}`, ['confirm']])),
}

export function createPcProxy({
  base = process.env.PC_COMMAND_BASE || 'http://127.0.0.1:3081',
  origin = process.env.PC_COMMAND_ORIGIN || 'https://2ez.dinosaur-banana.ts.net:8443',
  fetcher = fetch, now = Date.now, ttl = TTL,
  sessionFile = process.env.PC_COMMAND_SESSION_FILE || null,
} = {}) {
  const target = new URL(base)
  if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password || target.search || target.hash || target.pathname !== '/') throw new Error('PC_COMMAND_BASE must be an HTTP origin.')
  if (new URL(origin).origin !== origin) throw new Error('PC_COMMAND_ORIGIN must be an exact origin.')
  const router = express.Router(), sessions = new Map()
  const wss = new WebSocketServer({ noServer: true, maxPayload: 32768, perMessageDeflate: false })
  const persist = () => {
    if (!sessionFile) return
    const temporary = `${sessionFile}.tmp`
    writeFileSync(temporary, JSON.stringify({ version: 1, base: target.origin, origin, sessions: [...sessions] }), { mode: 0o600 })
    renameSync(temporary, sessionFile)
  }
  if (sessionFile) {
    mkdirSync(path.dirname(sessionFile), { recursive: true, mode: 0o700 })
    try {
      const saved = JSON.parse(readFileSync(sessionFile, 'utf8'))
      if (saved.version === 1 && saved.base === target.origin && saved.origin === origin && Array.isArray(saved.sessions)) {
        for (const entry of saved.sessions.slice(0, 256)) {
          if (!Array.isArray(entry) || entry.length !== 2) continue
          const [id, session] = entry
          if (/^[a-f0-9]{64}$/.test(id) && session && /^pc_session=[a-f0-9]{64}$/.test(session.upstreamCookie)
            && Number.isFinite(session.expires) && session.expires > now() && session.expires <= now() + ttl) sessions.set(id, session)
        }
      }
    } catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  let opening = 0
  const idFor = req => (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1)
  const remove = id => {
    if (sessions.delete(id)) persist()
    for (const ws of wss.clients) if (ws.session === id) ws.close(1000, 'Signed out or session expired')
  }
  const sessionFor = req => {
    const id = idFor(req), session = sessions.get(id)
    if (session && session.expires > now()) {
      // Save at most daily; each visit refreshes the browser cookie below.
      if (session.expires - now() < ttl - Math.min(86400000, ttl / 2)) {
        session.expires = now() + ttl
        persist()
      }
      return session
    }
    if (session) remove(id)
    return null
  }
  const cookie = (req, res, id = '', age = 0) => {
    const secure = !/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(req.headers.host || '')
    res.setHeader('Set-Cookie', `${COOKIE}=${id}; HttpOnly; SameSite=Strict; Path=/pc-api; Max-Age=${age}${secure ? '; Secure' : ''}`)
  }
  const establish = (req, res, upstreamCookie) => {
    for (const [id, session] of sessions) if (session.expires <= now()) remove(id)
    if (sessions.size >= 256) throw new Error('Too many sessions')
    remove(idFor(req))
    const id = randomBytes(32).toString('hex')
    sessions.set(id, { upstreamCookie, expires: now() + ttl })
    persist()
    cookie(req, res, id, Math.floor(ttl / 1000))
  }
  const upstream = (endpoint, method = 'GET', data, session) => fetcher(`${target.origin}/api${endpoint}`, {
    method, redirect: 'error', signal: AbortSignal.timeout(45000),
    headers: { Accept: 'application/json', Origin: origin, ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}), ...(session?.upstreamCookie ? { Cookie: session.upstreamCookie } : {}) },
    body: method === 'GET' ? undefined : JSON.stringify(data || {}),
  })
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    const allowed = fields[`${req.method} ${req.path}`]
    if (!allowed || req.url.includes('?')) return res.status(404).json({ error: 'Unsupported PC operation.' })
    if (req.method !== 'GET') {
      let valid = false
      try { valid = new URL(req.get('Origin')).host === req.get('Host') } catch { /* Require a browser origin. */ }
      if (!valid || req.get('Sec-Fetch-Site') === 'cross-site' || req.get('X-2ez-pc') !== '1') return res.status(403).json({ error: 'Use the dashboard to control your PC.' })
    }
    next()
  })
  router.use(express.json({ limit: '16kb' }))
  router.use(async (req, res) => {
    const endpoint = req.path, allowed = fields[`${req.method} ${endpoint}`], data = req.body || {}
    if (typeof data !== 'object' || Array.isArray(data) || Object.keys(data).some(k => !allowed.includes(k))
      || Object.values(data).some(v => typeof v !== 'string' && typeof v !== 'number')
      || Object.values(data).some(v => typeof v === 'string' && v.length > 1024)
      || (endpoint.startsWith('/actions/') && data.confirm !== endpoint.split('/').at(-1))
      || (endpoint === '/login' && (typeof data.password !== 'string' || !data.password))
      || (endpoint === '/upsnap/connect' && (!data.identity || !data.password))) return res.status(400).json({ error: 'Invalid PC request. Check the supplied values.' })
    const session = sessionFor(req)
    if (!session && !['/session', '/login', '/logout'].includes(endpoint)) return res.status(401).json({ error: 'Sign in to PC Command Centre.' })
    if (endpoint === '/logout') cookie(req, res)
    try {
      const response = await upstream(endpoint, req.method, data, session)
      const result = await response.json()
      if (endpoint === '/login' && response.ok) {
        const upstreamCookie = response.headers.get('set-cookie')?.match(/(?:^|,\s*)pc_session=([a-f0-9]{64})(?:;|$)/)?.[1]
        if (!upstreamCookie) throw new Error('Invalid upstream session')
        establish(req, res, `pc_session=${upstreamCookie}`)
      }
      if (endpoint === '/session' && response.ok) {
        if (!result.authenticated) { remove(idFor(req)); cookie(req, res) }
        else if (!session) {
          if (!result.demo) throw new Error('Unexpected anonymous session')
          establish(req, res, null)
        }
      }
      if (session && response.ok && !['/login', '/logout'].includes(endpoint) && sessions.has(idFor(req))) cookie(req, res, idFor(req), Math.floor(ttl / 1000))
      if (response.status === 401 || endpoint === '/logout') { remove(idFor(req)); cookie(req, res) }
      return res.status(response.status).json(result)
    } catch {
      const uncertain = endpoint.startsWith('/actions/')
      return res.status(502).json({ error: uncertain ? 'The controller did not confirm delivery. Check the PC before trying another power action.' : 'Cannot reach PC Command Centre. Check the service and try again.', ...(uncertain ? { deliveryUnconfirmed: true } : {}) })
    } finally {
      // Logout must also disconnect local terminals if the controller is unavailable.
      if (endpoint === '/logout') { remove(idFor(req)); if (!res.headersSent) cookie(req, res) }
    }
  })
  router.use((err, _req, res, next) => {
    void next
    res.status(err.status || 500).json({ error: err.type === 'entity.too.large' ? 'PC request is too large.' : 'Invalid PC request.' })
  })

  async function handleUpgrade(req, socket, head, permits) {
    const reject = code => { if (!socket.destroyed) socket.end(`HTTP/1.1 ${code}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`) }
    if (req.url !== '/pc-api/terminal') return reject('404 Not Found')
    if (!permits(req, true)) return reject('403 Forbidden')
    const session = sessionFor(req), id = idFor(req)
    if (!session) return reject('401 Unauthorized')
    if (opening + wss.clients.size >= 3) return reject('429 Too Many Requests')
    opening++
    let remote
    try {
      const response = await upstream('/session', 'GET', undefined, session)
      if (!response.ok || !(await response.json()).authenticated) { remove(id); return reject('401 Unauthorized') }
      if (socket.destroyed || sessionFor(req) !== session) return reject('401 Unauthorized')
      remote = new WebSocket(`${target.origin.replace(/^http/, 'ws')}/terminal`, {
        origin, headers: session.upstreamCookie ? { Cookie: session.upstreamCookie } : {}, handshakeTimeout: 10000,
        maxPayload: 262144, perMessageDeflate: false,
      })
      // Pause so immediate ready/output frames survive the downstream handshake.
      await new Promise((resolve, rejectOpen) => { remote.once('open', () => { remote.pause(); resolve() }); remote.once('error', rejectOpen) })
      if (socket.destroyed || sessionFor(req) !== session) { remote.terminate(); return reject('401 Unauthorized') }
      wss.handleUpgrade(req, socket, head, ws => {
        ws.session = id
        let alive = true
        const send = (to, message, binary) => {
          if (to.readyState !== WebSocket.OPEN || to.bufferedAmount > 1048576) { ws.terminate(); remote.terminate(); return }
          to.send(message, { binary })
        }
        ws.on('message', (data, binary) => send(remote, data, binary))
        remote.on('message', (data, binary) => send(ws, data, binary))
        ws.on('pong', () => { alive = true })
        const heartbeat = setInterval(() => {
          if (!alive || sessionFor(req) !== session) { ws.terminate(); return }
          alive = false; ws.ping()
        }, 30000)
        heartbeat.unref()
        ws.on('close', () => { clearInterval(heartbeat); remote.close() })
        remote.on('close', (code, reason) => ws.close(code === 1005 ? 1000 : code === 1006 ? 1011 : code, reason))
        ws.on('error', () => remote.terminate())
        remote.on('error', () => ws.close(1011, 'PC terminal disconnected'))
        remote.resume()
      })
    } catch { remote?.terminate(); reject('502 Bad Gateway') }
    finally { opening-- }
  }
  const close = () => { for (const ws of wss.clients) ws.terminate(); sessions.clear(); wss.close() }
  return { router, handleUpgrade, close }
}
