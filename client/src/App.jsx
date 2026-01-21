import React, { useEffect, useMemo, useState } from 'react';
import { apiGet, apiPost } from './api.js';

export default function App() {
  const [health, setHealth] = useState(null);
  const [settings, setSettings] = useState(null);
  const [username, setUsername] = useState('');
  const [queue, setQueue] = useState([]);
  const [status, setStatus] = useState('');

  const canTest = useMemo(() => username.trim().length > 0, [username]);

  async function refresh() {
    const h = await apiGet('/api/health');
    setHealth(h);
    const s = await apiGet('/api/settings');
    setSettings(s);
    const q = await apiGet('/api/queue');
    setQueue(Array.isArray(q?.items) ? q.items : []);
  }

  useEffect(() => {
    refresh().catch(() => {});
    const t = setInterval(() => refresh().catch(() => {}), 1500);
    return () => clearInterval(t);
  }, []);

  async function saveSettings() {
    setStatus('Saving...');
    const r = await apiPost('/api/settings', settings);
    setStatus(r?.ok ? 'Saved.' : (r?.error || 'Save failed'));
    setTimeout(() => setStatus(''), 1200);
  }

  async function testShoutout() {
    if (!canTest) return;
    setStatus('Queueing...');
    const r = await apiPost('/api/shoutout/test', { username: username.trim() });
    setStatus(r?.ok ? 'Queued.' : (r?.error || 'Failed'));
    setUsername('');
    setTimeout(() => setStatus(''), 1200);
  }

  return (
    <div className="container">
      <div className="row" style={{ alignItems: 'stretch' }}>
        <div className="card" style={{ flex: '2 1 520px' }}>
          <div className="h1">Shoutout Player (Standalone)</div>
          <div className="small">Server: <span className="code">{health?.name || '...'}</span> | Port: <span className="code">{health?.port ?? '...'}</span></div>
          <div style={{ height: 12 }} />

          <div className="row">
            <div>
              <label className="label" htmlFor="so-test-username">Test username</label>
              <input
                id="so-test-username"
                className="input"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="example_user"
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'end', gap: 10 }}>
              <button className="btn" onClick={testShoutout} disabled={!canTest}>Queue test shoutout</button>
              <button className="btn" onClick={refresh}>Refresh</button>
            </div>
          </div>

          <div style={{ height: 12 }} />
          <div className="small">Status: <span className="code">{status || 'idle'}</span></div>

          <div style={{ height: 12 }} />
          <div className="h1" style={{ fontSize: 16 }}>Queue</div>
          <ul className="queue">
            {queue.length === 0 ? (
              <li className="small">No items.</li>
            ) : queue.map((it) => (
              <li key={it.id}>
                <div><b>@{it.username}</b> <span className="small">({it.reason})</span></div>
                <div className="small">Created: <span className="code">{it.createdAt}</span></div>
              </li>
            ))}
          </ul>
        </div>

        <div className="card" style={{ flex: '1 1 320px' }}>
          <div className="h1" style={{ fontSize: 16 }}>Settings</div>
          {!settings ? (
            <div className="small">Loading...</div>
          ) : (
            <>
              <label className="label" htmlFor="so-twitch-channel">Twitch channel</label>
              <input
                id="so-twitch-channel"
                className="input"
                value={settings.channel || ''}
                onChange={(e) => setSettings({ ...settings, channel: e.target.value })}
                placeholder="your_channel"
              />

              <div style={{ height: 10 }} />
              <label className="label" htmlFor="so-eligible-roles">Eligible roles (comma)</label>
              <input
                id="so-eligible-roles"
                className="input"
                value={settings.eligibleRoles || ''}
                onChange={(e) => setSettings({ ...settings, eligibleRoles: e.target.value })}
                placeholder="vip,mod,mip"
              />

              <div style={{ height: 10 }} />
              <label className="label" htmlFor="so-daily-cooldown">Daily cooldown hours</label>
              <input
                id="so-daily-cooldown"
                className="input"
                type="number"
                value={settings.dailyCooldownHours ?? 24}
                onChange={(e) => setSettings({ ...settings, dailyCooldownHours: Number(e.target.value || 24) })}
              />

              <div style={{ height: 10 }} />
              <label className="label" htmlFor="so-db-path">StreamDachi DB path (optional)</label>
              <input
                id="so-db-path"
                className="input"
                value={settings.streamdachiDbPath || ''}
                onChange={(e) => setSettings({ ...settings, streamdachiDbPath: e.target.value })}
                placeholder="C:\\...\\StreamDachi.db"
              />

              <div style={{ height: 12 }} />
              <button className="btn" onClick={saveSettings}>Save settings</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
