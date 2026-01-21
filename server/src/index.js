import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const root = path.resolve(__dirname, '..', '..')

const settingsPath = path.join(root, 'Settings', 'app-settings.json')
const dataDir = path.join(root, 'data')
const storePath = path.join(dataDir, 'shoutout-player-store.json')

function readJson(p, fallback) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'))
  } catch {
    return fallback
  }
}

function writeJson(p, obj) {
  fs.mkdirSync(path.dirname(p), { recursive: true })
  fs.writeFileSync(p, JSON.stringify(obj, null, 2), 'utf8')
}

function loadSettings() {
  const s = readJson(settingsPath, null)
  if (!s) {
    return {
      shoutouts: {
        enabled: true,
        vipOnly: true,
        firstChatPerDayOnly: true,
        cooldownSeconds: 15,
        template: 'Shoutout to {user}! Go check them out: https://twitch.tv/{user}',
        playTTS: false
      },
      server: { port: 5179 }
    }
  }
  return s
}

function todayKey(d = new Date()) {
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

function newId() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

function getStore() {
  return readJson(storePath, {
    queue: [],
    history: {},
    lastEnqueueAt: 0
  })
}

function saveStore(store) {
  writeJson(storePath, store)
}

function send(res, status, body, headers = {}) {
  const json = typeof body === 'string' ? body : JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    ...headers
  })
  res.end(json)
}

async function readBody(req) {
  return await new Promise(resolve => {
    let data = ''
    req.on('data', chunk => {
      data += chunk
      if (data.length > 2_000_000) req.destroy()
    })
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {})
      } catch {
        resolve({})
      }
    })
  })
}

function applyTemplate(template, user) {
  return template.replaceAll('{user}', user)
}

function maybeEnqueueShoutout(payload) {
  const settings = loadSettings()
  const store = getStore()

  const user = String(payload.user || '').trim()
  if (!user) return { ok: false, reason: 'missing_user' }

  const isVip = Boolean(payload.isVip)
  const isMip = Boolean(payload.isMip)

  const { shoutouts } = settings
  if (!shoutouts?.enabled) return { ok: false, reason: 'disabled' }

  if (shoutouts.vipOnly && !isVip) return { ok: false, reason: 'not_vip' }

  const now = Date.now()
  const cooldownMs = Math.max(0, Number(shoutouts.cooldownSeconds || 0)) * 1000
  if (cooldownMs && now - Number(store.lastEnqueueAt || 0) < cooldownMs) {
    return { ok: false, reason: 'cooldown' }
  }

  const day = todayKey()
  store.history[day] = store.history[day] || {}

  if (shoutouts.firstChatPerDayOnly) {
    if (store.history[day][user.toLowerCase()]) return { ok: false, reason: 'already_shouted_today' }
  }

  const message = applyTemplate(String(shoutouts.template || ''), user)

  const item = {
    id: newId(),
    user,
    message,
    createdAt: new Date().toISOString(),
    meta: { isVip, isMip }
  }

  store.queue.push(item)
  store.lastEnqueueAt = now
  store.history[day][user.toLowerCase()] = { at: item.createdAt, isVip, isMip }
  saveStore(store)

  return { ok: true, item }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://localhost')

    if (req.method === 'GET' && url.pathname === '/api/settings') {
      const settings = loadSettings()
      return send(res, 200, { shoutouts: settings.shoutouts })
    }

    if (req.method === 'GET' && url.pathname === '/api/queue') {
      const store = getStore()
      return send(res, 200, { items: store.queue })
    }

    if (req.method === 'POST' && url.pathname === '/api/queue/clear') {
      const store = getStore()
      store.queue = []
      saveStore(store)
      return send(res, 200, { ok: true })
    }

    if (req.method === 'POST' && (url.pathname === '/api/queue/play' || url.pathname === '/api/queue/skip')) {
      const body = await readBody(req)
      const id = String(body.id || '')
      if (!id) return send(res, 400, 'missing id')
      const store = getStore()
      store.queue = store.queue.filter(i => i.id !== id)
      saveStore(store)
      return send(res, 200, { ok: true })
    }

    if (req.method === 'POST' && url.pathname === '/api/event/chat-message') {
      const body = await readBody(req)
      const r = maybeEnqueueShoutout(body)
      return send(res, 200, r)
    }

    return send(res, 404, 'Not found')
  } catch (e) {
    return send(res, 500, String(e?.message || e))
  }
})

const settings = loadSettings()
const port = Number(settings.server?.port || 5179)

server.listen(port, '0.0.0.0', () => {
  console.log(`Shoutout Player server listening on http://localhost:${port}`)
})
