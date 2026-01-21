import React, { useEffect, useMemo, useState } from 'react'

type Settings = {
  shoutouts: {
    enabled: boolean
    vipOnly: boolean
    firstChatPerDayOnly: boolean
    cooldownSeconds: number
    template: string
    playTTS: boolean
  }
}

type QueueItem = {
  id: string
  user: string
  message: string
  createdAt: string
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init
  })
  if (!res.ok) {
    const txt = await res.text().catch(() => '')
    throw new Error(txt || `HTTP ${res.status}`)
  }
  return (await res.json()) as T
}

export default function App() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [queue, setQueue] = useState<QueueItem[]>([])
  const [error, setError] = useState<string>('')

  const next = useMemo(() => queue[0], [queue])

  async function refresh() {
    const [s, q] = await Promise.all([
      api<Settings>('/settings'),
      api<{ items: QueueItem[] }>('/queue')
    ])
    setSettings(s)
    setQueue(q.items)
  }

  useEffect(() => {
    refresh().catch(e => setError(String(e.message || e)))
    const t = setInterval(() => {
      refresh().catch(() => {})
    }, 1000)
    return () => clearInterval(t)
  }, [])

  async function playNow() {
    if (!next) return
    setError('')
    await api('/queue/play', {
      method: 'POST',
      body: JSON.stringify({ id: next.id })
    })
    await refresh()
  }

  async function skip() {
    if (!next) return
    setError('')
    await api('/queue/skip', {
      method: 'POST',
      body: JSON.stringify({ id: next.id })
    })
    await refresh()
  }

  async function clear() {
    setError('')
    await api('/queue/clear', { method: 'POST' })
    await refresh()
  }

  return (
    <div style={{ fontFamily: 'Segoe UI, system-ui, sans-serif', padding: 16, maxWidth: 1000, margin: '0 auto' }}>
      <h1 style={{ margin: 0 }}>Shoutout Player</h1>

      {error ? (
        <div style={{ marginTop: 12, padding: 12, border: '1px solid #444' }}>{error}</div>
      ) : null}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginTop: 16 }}>
        <div style={{ padding: 16, border: '1px solid #444', borderRadius: 8 }}>
          <h2 style={{ marginTop: 0 }}>Now / Next</h2>
          {next ? (
            <>
              <div style={{ fontSize: 20, fontWeight: 700 }}>{next.user}</div>
              <div style={{ marginTop: 8, whiteSpace: 'pre-wrap' }}>{next.message}</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button onClick={playNow}>Play</button>
                <button onClick={skip}>Skip</button>
                <button onClick={clear}>Clear</button>
              </div>
            </>
          ) : (
            <div>No queued shoutouts.</div>
          )}
        </div>

        <div style={{ padding: 16, border: '1px solid #444', borderRadius: 8 }}>
          <h2 style={{ marginTop: 0 }}>Settings (Read-only)</h2>
          {settings ? (
            <pre style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{JSON.stringify(settings, null, 2)}</pre>
          ) : (
            <div>Loading...</div>
          )}
          <div style={{ marginTop: 12, fontSize: 12, opacity: 0.8 }}>
            Edit Settings/app-settings.json while the app is closed.
          </div>
        </div>
      </div>

      <div style={{ marginTop: 16, padding: 16, border: '1px solid #444', borderRadius: 8 }}>
        <h2 style={{ marginTop: 0 }}>Queue</h2>
        <div style={{ display: 'grid', gap: 8 }}>
          {queue.length ? (
            queue.map((i, idx) => (
              <div key={i.id} style={{ padding: 12, border: '1px solid #333', borderRadius: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <div style={{ fontWeight: 700 }}>
                    {idx + 1}. {i.user}
                  </div>
                  <div style={{ fontSize: 12, opacity: 0.75 }}>{new Date(i.createdAt).toLocaleString()}</div>
                </div>
                <div style={{ marginTop: 6, whiteSpace: 'pre-wrap' }}>{i.message}</div>
              </div>
            ))
          ) : (
            <div>Empty.</div>
          )}
        </div>
      </div>

      <div style={{ marginTop: 12, fontSize: 12, opacity: 0.8 }}>
        API: POST /api/event/chat-message with {{"user":"name","isVip":true}} to enqueue.
      </div>
    </div>
  )
}
