const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

function readAppConfig() {
  try {
    const p = path.join(__dirname, 'app-config.json');
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (_) {
    return { liveUrl: '', buildId: 'local' };
  }
}

function createWindow() {
  const cfg = readAppConfig();
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#0a0c12',
    icon: path.join(__dirname, '..', 'assets', 'icon.ico'),
    title: 'MahaPhotoRoom — MAHA PHOTO STUDIO | MAHA INDUSTRIES',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  win.setMenuBarVisibility(false);

  const localIndex = path.join(__dirname, '..', 'index.html');
  // Auto-update: load live GitHub Pages index.html when online, fall back seamlessly to local offline bundle
  if (cfg.liveUrl && cfg.liveUrl.startsWith('https://')) {
    win.loadURL(cfg.liveUrl).catch(() => {
      win.loadFile(localIndex);
    });
    win.webContents.on('did-fail-load', () => {
      if (!win.webContents.getURL().startsWith('file://')) {
        win.loadFile(localIndex);
      }
    });
  } else {
    win.loadFile(localIndex);
  }
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
