import express from 'express';
import path from 'path';
import fs from 'fs';
import http from 'http';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const require = createRequire(import.meta.url);
let BetterSqlite3 = null;
try { BetterSqlite3 = require('better-sqlite3'); } catch { BetterSqlite3 = null; }

const isProd = process.env.NODE_ENV === 'production';
const HOST = '0.0.0.0';
const REQUESTED_PORT = parseInt(process.env.PORT || '5310', 10);

const ROOT = path.resolve(__dirname, '..');
const SETTINGS_DIR = path.resolve(ROOT, 'Settings');
const SETTINGS_PATH = path.resolve(SETTINGS_DIR, 'app-settings.json');
const PORT_FILE = path.resolve(process.cwd(), '.shoutout-port');

function ensureDir(p) { try { fs.mkdirSync(p, { recursive: true }); } catch {} }
function readJson(p, fallback) { try { return JSON.parse(fs.readFileSync(p, 'utf-8')); } catch { return fallback; } }
function writeJson(p, obj) { fs.writeFileSync(p, JSON.stringify(obj, null, 2)); }

const DEFAULT_SETTINGS = {
  channel: '',
  eligibleRoles: 'vip,mip,mod',
  dailyCooldownHours: 24,
  streamdachiDbPath: ''
};

ensureDir(SETTINGS_DIR);
if (!fs.existsSync(SETTINGS_PATH)) writeJson(SETTINGS_PATH, DEFAULT_SETTINGS);

let settings = { ...DEFAULT_SETTINGS, ...readJson(SETTINGS_PATH, {}) };

// lightweight in-memory queue (persisting to DB is optional/when configured)
let queue = [];
let seq = 1;

function nowIso() { return new Date().toISOString(); }

function openDbIfPossible() {
  const dbPath = process.env.STREAMDACHI_DB_PATH || settings.streamdachiDbPath;
  if (!dbPath) return null;
  if (!BetterSqlite3) return null;
  try {
    if (!fs.existsSync(dbPath)) return null;
    return new BetterSqlite3(dbPath);
  } catch {
    return null;
  }
}

function recordShoutoutToDb({ username, reason }) {
  const db = openDbIfPossible();
  if (!db) return { ok: false, skipped: true };

  // Create table if not exists (namespaced so it won't collide)
  db.exec(`
    CREATE TABLE IF NOT EXISTS shoutout_player_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  const stmt = db.prepare('INSERT INTO shoutout_player_events (username, reason, created_at) VALUES (?, ?, ?)');
  stmt.run(username, reason, nowIso());
  return { ok: true };
}

const app = express();
app.use(express.json({ limit: '2mb' }));

// no-deps CORS (local tools)
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.get('/health', (_req, res) => res.json({ ok: true, name: 'Shoutout Player' }));
app.get('/api/health', (_req, res) => res.json({ ok: true, name: 'Shoutout Player', port: process.env.__BOUND_PORT || null }));

app.get('/api/settings', (_req, res) => res.json(settings));
app.post('/api/settings', (req, res) => {
  const next = req.body || {};
  settings = {
    ...settings,
    channel: String(next.channel || ''),
    eligibleRoles: String(next.eligibleRoles || 'vip,mip,mod'),
    dailyCooldownHours: Number.isFinite(Number(next.dailyCooldownHours)) ? Number(next.dailyCooldownHours) : 24,
    streamdachiDbPath: String(next.streamdachiDbPath || '')
  };
  try {
    writeJson(SETTINGS_PATH, settings);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: e?.message || 'save failed' });
  }
});

app.get('/api/queue', (_req, res) => res.json({ ok: true, items: queue.slice(0, 50) }));

app.post('/api/shoutout/test', (req, res) => {
  const username = String(req.body?.username || '').trim();
  if (!username) return res.status(400).json({ ok: false, error: 'missing username' });

  const item = {
    id: String(seq++),
    username,
    reason: 'test',
    createdAt: nowIso()
  };
  queue.unshift(item);

  // optional DB record
  try { recordShoutoutToDb({ username, reason: item.reason }); } catch {}

  res.json({ ok: true, item });
});

// --- UI serving (Vite middleware in dev, static in prod) ---
async function start() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      root: path.resolve(ROOT, 'client'),
      cacheDir: process.env.SHOUTOUT_VITE_CACHE_DIR || path.resolve(ROOT, '.vite-cache'),
      server: { middlewareMode: true },
      appType: 'custom'
    });
    app.use(vite.middlewares);

    app.use('*', async (req, res, next) => {
      try {
        const url = req.originalUrl;
        let template = await vite.transformIndexHtml(url, fs.readFileSync(path.resolve(ROOT, 'client/index.html'), 'utf-8'));
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (e) {
        vite.ssrFixStacktrace(e);
        next(e);
      }
    });
  } else {
    const dist = path.resolve(ROOT, 'client/dist');
    app.use(express.static(dist));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  const server = http.createServer(app);

  function buildPortCandidates() {
    const seen = new Set();
    const add = (p) => { if (Number.isInteger(p) && p > 0 && p < 65536) seen.add(p); };
    add(REQUESTED_PORT);
    for (let p = REQUESTED_PORT + 1; p <= REQUESTED_PORT + 10; p++) add(p);
    return [...seen];
  }

  for (const p of buildPortCandidates()) {
    try {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(p, HOST, () => resolve());
      });
      process.env.__BOUND_PORT = String(p);
      try { fs.writeFileSync(PORT_FILE, String(p), 'utf-8'); } catch {}
      console.log(`[Shoutout Player] http://127.0.0.1:${p}/`);
      return;
    } catch (e) {
      if (e?.code === 'EADDRINUSE') continue;
      throw e;
    }
  }
  throw new Error('No available port found');
}

start().catch((e) => {
  console.error(e);
  process.exit(1);
});
