import assert from 'node:assert/strict'
import test from 'node:test'
import express from 'express'
import { WebSocket, WebSocketServer } from 'ws'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createPcProxy } from '../pc-proxy.js'
import { createAccessPolicy } from '../access-policy.js'
import { attachWebSocketRouter } from '../websocket-router.js'
import { attachTerminal } from '../terminal-server.js'

const upstreamToken = 'a'.repeat(64)
async function fixture(t, options = {}) {
  const calls = [], sessions = new Set(); let fail = false, actionStatus = 202
  const upstream = express(); upstream.use(express.json())
  upstream.use('/api', (req, res) => {
    calls.push({ path: req.path, method: req.method, data: req.body, cookie: req.get('Cookie'), origin: req.get('Origin') })
    if (fail) return res.status(502).send('<html>unavailable</html>')
    if (req.path === '/login') { sessions.add(upstreamToken); res.set('Set-Cookie', `pc_session=${upstreamToken}; HttpOnly; Secure; Path=/`); return res.json({ ok: true }) }
    const authenticated = sessions.has(req.get('Cookie')?.split('=')[1])
    if (req.path === '/session') return res.json({ authenticated, demo: false })
    if (!authenticated) return res.status(401).json({ error: 'Please sign in.' })
    if (req.path === '/logout') { sessions.clear(); return res.json({ ok: true }) }
    if (req.path.startsWith('/actions/')) return res.status(actionStatus).json(actionStatus === 409 ? { error: 'A power action is already in progress.' } : { ok: true, message: 'Waiting for SSH.' })
    res.json({ state: 'online', reachable: true })
  })
  const upstreamServer = upstream.listen(0, '127.0.0.1'); await once(upstreamServer, 'listening')
  const remoteWss = new WebSocketServer({ server: upstreamServer, path: '/terminal' }); let terminalRequests = 0
  remoteWss.on('connection', (ws, req) => {
    terminalRequests++; calls.push({ path: '/terminal', cookie: req.headers.cookie, origin: req.headers.origin })
    ws.send(JSON.stringify({ type: 'ready', data: null }))
    ws.send(JSON.stringify({ type: 'output', data: Buffer.from('Fedora ✓').toString('base64') }))
    ws.on('message', data => { if (data.toString() === 'close-without-code') ws.close(); else ws.send(data.toString()) })
  })
  const createProxy = () => createPcProxy({ base: `http://127.0.0.1:${upstreamServer.address().port}`, origin: 'https://pc.test:8443', ...options })
  let pc = createProxy()
  const app = express(); app.use('/pc-api', (req, res, next) => pc.router(req, res, next))
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening')
  const origin = `http://127.0.0.1:${server.address().port}`, policy = createAccessPolicy({ origins: origin })
  const routes = new Map([['/pc-api/terminal', (req, socket, head) => pc.handleUpgrade(req, socket, head, policy.permits)]])
  const writes = [], pty = { spawn: () => ({ onData() {}, onExit() {}, write: data => writes.push(data), resize() {}, kill() {} }) }
  const hostWss = attachTerminal({ httpServer: server, WebSocketServer, pty, shell: { file: 'fake', args: [] }, permits: policy.permits, upgradeRoutes: routes })
  attachWebSocketRouter(server, routes)
  t.after(async () => {
    pc.close(); for (const ws of hostWss.clients) ws.terminate(); for (const ws of remoteWss.clients) ws.terminate()
    await Promise.all([server, upstreamServer].map(s => new Promise(resolve => { s.close(resolve); s.closeAllConnections() })))
  })
  const request = (endpoint, method = 'GET', data, headers = {}) => fetch(`${origin}/pc-api/${endpoint}`, {
    method, headers: { Origin: origin, 'Content-Type': 'application/json', 'X-2ez-pc': '1', ...headers }, body: method === 'GET' ? undefined : JSON.stringify(data || {}),
  })
  const login = async () => { const response = await request('login', 'POST', { password: 'example-password' }); assert.equal(response.status, 200); return response.headers.get('set-cookie').split(';')[0] }
  return { restart: () => { pc.close(); pc = createProxy() }, request, login, calls, sessions, writes, origin, fail: value => { fail = value }, actionStatus: value => { actionStatus = value }, terminalRequests: () => terminalRequests }
}

test('per-browser login maps upstream cookies, isolates anonymous users and expires sessions', async t => {
  let now = 1000
  const f = await fixture(t, { now: () => now, ttl: 10000 })
  assert.deepEqual(await (await f.request('session')).json(), { authenticated: false, demo: false })
  assert.equal((await f.request('status')).status, 401)
  const cookie = await f.login(); assert.doesNotMatch(cookie, new RegExp(upstreamToken))
  assert.equal((await f.request('status', 'GET', null, { Cookie: `${cookie}; unrelated=private` })).status, 200)
  assert.equal(f.calls.at(-1).cookie, `pc_session=${upstreamToken}`)
  assert.equal(f.calls.at(-1).origin, 'https://pc.test:8443')
  assert.equal((await f.request('status')).status, 401)
  now += 11000
  assert.equal((await f.request('status', 'GET', null, { Cookie: cookie })).status, 401)
})
test('restricts routes, origins, request headers and action confirmations before forwarding', async t => {
  const f = await fixture(t), cookie = await f.login(), headers = { Cookie: cookie }, count = f.calls.length
  assert.equal((await f.request('actions/shutdown', 'POST', { confirm: 'shutdown' }, { ...headers, Origin: 'https://evil.test' })).status, 403)
  assert.equal((await f.request('actions/shutdown', 'POST', { confirm: 'shutdown' }, { ...headers, Origin: '' })).status, 403)
  assert.equal((await f.request('actions/shutdown', 'POST', { confirm: 'shutdown' }, { ...headers, 'X-2ez-pc': '' })).status, 403)
  assert.equal((await f.request('actions/shutdown', 'POST', { confirm: 'shutdown' }, { ...headers, 'Sec-Fetch-Site': 'cross-site' })).status, 403)
  assert.equal((await f.request('actions/shutdown', 'POST', { confirm: 'restart' }, headers)).status, 400)
  assert.equal((await f.request('actions/shutdown', 'POST', { confirm: 'shutdown', command: 'bad' }, headers)).status, 400)
  assert.equal((await f.request('actions/exec', 'POST', {}, headers)).status, 404)
  assert.equal((await f.request('status?target=other', 'GET', null, headers)).status, 404)
  assert.equal(f.calls.length, count)
})
test('preserves action results and does not retry unconfirmed delivery', async t => {
  const f = await fixture(t), cookie = await f.login(), headers = { Cookie: cookie }
  let response = await f.request('actions/restart', 'POST', { confirm: 'restart' }, headers)
  assert.equal(response.status, 202); assert.deepEqual(f.calls.at(-1).data, { confirm: 'restart' })
  f.actionStatus(409); response = await f.request('actions/restart', 'POST', { confirm: 'restart' }, headers)
  assert.equal(response.status, 409)
  f.fail(true); const count = f.calls.length
  response = await f.request('actions/wake', 'POST', { confirm: 'wake' }, headers)
  assert.equal(response.status, 502); assert.equal((await response.json()).deliveryUnconfirmed, true); assert.equal(f.calls.length, count + 1)
})
test('controller restart invalidates local sign-in and logout clears local sessions during outage', async t => {
  const f = await fixture(t), cookie = await f.login(), headers = { Cookie: cookie }
  f.sessions.clear()
  const response = await f.request('session', 'GET', null, headers)
  assert.equal((await response.json()).authenticated, false); assert.match(response.headers.get('set-cookie'), /Max-Age=0/)
  assert.equal((await f.request('status', 'GET', null, headers)).status, 401)
  const newCookie = await f.login(); f.fail(true)
  const logout = await f.request('logout', 'POST', {}, { Cookie: newCookie })
  assert.match(logout.headers.get('set-cookie'), /Max-Age=0/)
  assert.equal((await f.request('status', 'GET', null, { Cookie: newCookie })).status, 401)
})
const connect = (origin, path, headers) => new WebSocket(`${origin.replace('http:', 'ws:')}${path}`, { headers })
const rejected = async (origin, path, headers, status) => {
  const ws = connect(origin, path, headers)
  await new Promise((resolve, reject) => {
    ws.on('open', () => reject(new Error('Unexpected connection')))
    ws.on('error', reject)
    ws.on('unexpected-response', (_req, response) => { response.resume(); try { assert.equal(response.statusCode, status); resolve() } catch (e) { reject(e) } })
  })
}
test('both terminals route independently; PC validates sessions and forwards ready, UTF-8 and input', async t => {
  const f = await fixture(t), cookie = await f.login()
  await rejected(f.origin, '/pc-api/terminal', { Cookie: cookie }, 403)
  await rejected(f.origin, '/pc-api/terminal', { Cookie: cookie, Origin: 'https://evil.test' }, 403)
  await rejected(f.origin, '/pc-api/terminal', { Origin: f.origin }, 401)
  await rejected(f.origin, '/unknown', { Origin: f.origin }, 404)
  assert.equal(f.terminalRequests(), 0)
  const host = connect(f.origin, '/terminal', { Origin: f.origin }); await once(host, 'open')
  host.send(JSON.stringify({ type: 'input', data: 'host-only' }))
  const pc = connect(f.origin, '/pc-api/terminal', { Origin: f.origin, Cookie: cookie }), messages = []
  pc.on('message', data => messages.push(JSON.parse(data)))
  await once(pc, 'open')
  for (let i = 0; messages.length < 2 && i < 100; i++) await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(messages[0].type, 'ready'); assert.equal(Buffer.from(messages[1].data, 'base64').toString(), 'Fedora ✓')
  pc.send(JSON.stringify({ type: 'resize', cols: 100, rows: 30 })); await once(pc, 'message')
  assert.deepEqual(messages.at(-1), { type: 'resize', cols: 100, rows: 30 })
  assert.deepEqual(f.writes, ['host-only']); assert.equal(f.calls.find(call => call.path === '/terminal').origin, 'https://pc.test:8443')
  const closed = once(pc, 'close'); await f.request('logout', 'POST', {}, { Cookie: cookie }); await closed
  assert.equal(host.readyState, WebSocket.OPEN); host.close(); await once(host, 'close')
})

test('settings and UpSnap forward only supported fields', async t => {
  const f = await fixture(t), cookie = await f.login(), headers = { Cookie: cookie }
  const config = { name: 'Rig', host: '192.168.0.42', port: 22, username: 'gamer', mac: '00:11:22:33:44:55', broadcast: '192.168.0.255', fingerprint: `SHA256:${'a'.repeat(43)}` }
  assert.equal((await f.request('config', 'PUT', config, headers)).status, 200)
  assert.deepEqual(f.calls.at(-1).data, config)
  assert.equal((await f.request('upsnap/connect', 'POST', { identity: 'gamer', password: 'test-password' }, headers)).status, 200)
  assert.deepEqual(f.calls.at(-1).data, { identity: 'gamer', password: 'test-password' })
  assert.equal((await f.request('config', 'PUT', { ...config, keyPath: '/other/key' }, headers)).status, 400)
})
test('limits simultaneous PC terminals without affecting the host terminal', async t => {
  const f = await fixture(t), cookie = await f.login(), sockets = []
  for (let i = 0; i < 3; i++) { const ws = connect(f.origin, '/pc-api/terminal', { Origin: f.origin, Cookie: cookie }); await once(ws, 'open'); sockets.push(ws) }
  await rejected(f.origin, '/pc-api/terminal', { Origin: f.origin, Cookie: cookie }, 429)
  assert.equal(f.terminalRequests(), 3)
  for (const ws of sockets) { ws.close(); await once(ws, 'close') }
})
test('controller login rate limits are preserved and never automatically retried', async t => {
  let attempts = 0
  const f = await fixture(t, { fetcher: async () => { attempts++; return Response.json({ error: 'Try again in 15 minutes.' }, { status: 429 }) } })
  const response = await f.request('login', 'POST', { password: 'test-password' })
  assert.equal(response.status, 429); assert.equal(response.headers.get('set-cookie'), null); assert.equal(attempts, 1)
})

test('normal upstream terminal closure without a status code closes safely', async t => {
  const f = await fixture(t), cookie = await f.login()
  const ws = connect(f.origin, '/pc-api/terminal', { Origin: f.origin, Cookie: cookie }); await once(ws, 'open')
  const closed = once(ws, 'close'); ws.send('close-without-code')
  const [code] = await closed; assert.equal(code, 1000)
})

test('remembered device survives reloads and dashboard restarts, renews and signs out durably', async t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'pc-session-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const sessionFile = path.join(dir, 'sessions.json')
  let now = Date.now()
  const f = await fixture(t, { sessionFile, now: () => now })
  const cookie = await f.login(), headers = { Cookie: cookie }
  const saved = readFileSync(sessionFile, 'utf8')
  assert.equal(saved.includes('example-password'), false)
  assert.equal(statSync(sessionFile).mode & 0o777, 0o600)
  for (let i = 0; i < 3; i++) {
    f.restart()
    const response = await f.request('session', 'GET', null, headers)
    assert.equal((await response.json()).authenticated, true)
    assert.match(response.headers.get('set-cookie'), /HttpOnly; SameSite=Strict; Path=\/pc-api; Max-Age=34560000/)
  }
  now += 399 * 86400000
  assert.equal((await (await f.request('session', 'GET', null, headers)).json()).authenticated, true)
  f.restart(); now += 2 * 86400000
  assert.equal((await f.request('status', 'GET', null, headers)).status, 200)
  f.fail(true)
  assert.equal((await f.request('session', 'GET', null, headers)).status, 502)
  f.restart(); f.fail(false)
  assert.equal((await f.request('status', 'GET', null, headers)).status, 200)
  f.fail(true)
  await f.request('logout', 'POST', {}, headers)
  f.restart(); f.fail(false)
  assert.equal((await f.request('status', 'GET', null, headers)).status, 401)
  assert.equal((await f.request('status')).status, 401)
})
