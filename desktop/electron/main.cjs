const { app, BrowserWindow, Menu, ipcMain, Notification, clipboard } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ConnectWSServer, DEFAULT_PORT } = require('./wsServer.cjs');

let mainWindow = null;
let wsServer = null;
let lastRingingAlertAt = 0;

function getConfigPath() {
  return path.join(app.getPath('userData'), 'connect-config.json');
}

function loadOrCreateConfig() {
  const configPath = getConfigPath();
  try {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    if (raw.token && typeof raw.token === 'string') {
      return {
        token: raw.token,
        desktopName: raw.desktopName || os.hostname().replace(/\.local$/, ''),
        port: Number(raw.port) || DEFAULT_PORT,
      };
    }
  } catch {
    // First launch
  }

  const config = {
    token: crypto.randomBytes(24).toString('hex'),
    desktopName: os.hostname().replace(/\.local$/, ''),
    port: DEFAULT_PORT,
  };
  saveConfig(config);
  return config;
}

function saveConfig(config) {
  fs.mkdirSync(path.dirname(getConfigPath()), { recursive: true });
  fs.writeFileSync(getConfigPath(), JSON.stringify(config, null, 2), 'utf8');
}

function showNativeNotification({ title, body, otpCode }) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body });
  n.on('click', () => {
    if (otpCode) clipboard.writeText(String(otpCode));
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  n.show();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 920,
    minHeight: 620,
    backgroundColor: '#0f1115',
    titleBarStyle: 'hiddenInset',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (process.env.NODE_ENV === 'development') {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Guarantee Cmd+R / Cmd+Shift+R reload cleanly even when focused inside inputs or canvas
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && (input.meta || input.control) && input.key.toLowerCase() === 'r') {
      event.preventDefault();
      if (input.shift) {
        mainWindow.webContents.reloadIgnoringCache();
      } else {
        mainWindow.webContents.reload();
      }
    }
  });
}

function installAppMenu() {
  const template = [
    ...(process.platform === 'darwin'
      ? [{ label: 'DroidLink', submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] }]
      : []),
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function emitToRenderer(channel, data) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, data);
  }
}

app.whenReady().then(() => {
  const config = loadOrCreateConfig();

  wsServer = new ConnectWSServer({
    token: config.token,
    desktopName: config.desktopName,
    port: config.port,
    onVideoFrame: (buf) => {
      if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isLoading()) return;
      emitToRenderer('connect:video', buf);
    },
    onEvent: (event) => {
      emitToRenderer('connect:event', event);

      // Fire native macOS alerts for live incoming items
      if (event.type === 'sms_received') {
        const sender = event.payload.contactName || event.payload.address || 'SMS';
        const otp = event.payload.otpCode;
        showNativeNotification({
          title: otp ? `OTP ${otp} — ${sender}` : `SMS from ${sender}`,
          body: event.payload.body || '',
          otpCode: otp,
        });
      } else if (event.type === 'notification_posted') {
        showNativeNotification({
          title: `${event.payload.appName || 'Phone'} — ${event.payload.title || ''}`,
          body: event.payload.text || '',
        });
      } else if (event.type === 'call_state' && event.payload.state === 'ringing') {
        const now = Date.now();
        if (now - lastRingingAlertAt > 4000) {
          lastRingingAlertAt = now;
          const caller = event.payload.contactName || event.payload.number || 'Unknown caller';
          showNativeNotification({
            title: `Incoming Call — ${caller}`,
            body: 'Answer or decline in DroidLink.',
          });
        }
      } else if (event.type === 'call_state' && event.payload.state === 'idle') {
        lastRingingAlertAt = 0;
      }
    },
    onStatusChange: (status) => {
      emitToRenderer('connect:status', status);
    },
  });

  wsServer.start();
  installAppMenu();
  createWindow();

  // IPC Handlers — strictly scoped bridge between React UI and WebSocket
  ipcMain.handle('connect:get-status', () => ({
    connected: Boolean(wsServer.client && wsServer.client.readyState === 1),
    clientInfo: wsServer.clientInfo,
    pairing: wsServer.getPairingInfo(),
  }));

  ipcMain.handle('connect:rotate-token', () => {
    const newToken = crypto.randomBytes(24).toString('hex');
    config.token = newToken;
    saveConfig(config);
    wsServer.setToken(newToken);
    return wsServer.getPairingInfo();
  });

  ipcMain.handle('connect:send-command', (_evt, { type, payload }) => {
    return wsServer.send(type, payload);
  });

  ipcMain.handle('connect:copy-text', (_evt, text) => {
    clipboard.writeText(String(text ?? ''));
    return { ok: true };
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  if (wsServer) wsServer.stop();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
