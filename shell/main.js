const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

function readPortFile() {
  try {
    const p = path.resolve(process.cwd(), '.shoutout-port');
    if (!fs.existsSync(p)) return null;
    const n = parseInt(String(fs.readFileSync(p, 'utf-8')).trim(), 10);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    backgroundColor: '#0b0b0f',
    autoHideMenuBar: true,
    webPreferences: { nodeIntegration: false, contextIsolation: true },
    icon: path.join(__dirname, 'assets', 'app.ico')
  });

  const port = readPortFile();
  const url = process.env.APP_URL || (port ? `http://127.0.0.1:${port}/` : 'http://127.0.0.1:5310/');
  win.loadURL(url);
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
