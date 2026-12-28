const { app, BrowserWindow, Menu, Tray, nativeImage, dialog, ipcMain, Notification, clipboard, shell, powerSaveBlocker, powerMonitor } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');
const { ConnectWSServer, DEFAULT_PORT } = require('./wsServer.cjs');
const { DroidLinkFileServer, FILE_PORT } = require('./fileServer.cjs');
const { RelayClient, PairCodeRelayListener } = require('./relayClient.cjs');
const { resolveSafeHomePath, listMacFolder, guessMime, createMacImagePreview, getMacBatteryInfo } = require('./macFiles.cjs');

let mainWindow = null;
let tray = null;
let isQuitting = false;
const DEFAULT_RELAY_URL = 'wss://droidlink-cznf.onrender.com';

let wsServer = null;
let fileServer = null;
let relayClient = null;
let pairCodeRelay = null;
let relayStatus = { connected: false, status: 'Off' };
let keepAwakeId = null;
let scrcpyProc = null;
let lastRingingAlertAt = 0;
let appConfig = null;
const incomingRelayUploads = new Map(); // transferId -> { destPath, name, received, total }

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });
}

function getConfigPath() {
  return path.join(app.getPath('userData'), 'connect-config.json');
}

function loadOrCreateConfig() {
  const configPath = getConfigPath();
  try {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    if (raw.token && typeof raw.token === 'string') {
      const hasCustomRelay = Boolean(raw.customRelaySet);
      const loadedRelay = typeof raw.relayUrl === 'string' ? raw.relayUrl.trim() : '';
      return {
        token: raw.token,
        desktopName: raw.desktopName || os.hostname().replace(/\.local$/, ''),
        port: Number(raw.port) || DEFAULT_PORT,
        relayUrl: hasCustomRelay ? loadedRelay : (loadedRelay || DEFAULT_RELAY_URL),
        customRelaySet: hasCustomRelay,
        allowRemoteFiles: raw.allowRemoteFiles !== false,
        launchAtLogin: raw.launchAtLogin !== false,
        minimizeToTray: raw.minimizeToTray !== false,
        deviceNames: raw.deviceNames && typeof raw.deviceNames === 'object' ? raw.deviceNames : {},
      };
    }
  } catch {
    // First launch
  }

  const config = {
    token: crypto.randomBytes(24).toString('hex'),
    desktopName: os.hostname().replace(/\.local$/, ''),
    port: DEFAULT_PORT,
    relayUrl: DEFAULT_RELAY_URL,
    customRelaySet: false,
    allowRemoteFiles: true,
    launchAtLogin: true,
    minimizeToTray: true,
    deviceNames: {},
  };
  saveConfig(config);
  return config;
}

function saveConfig(config) {
  fs.mkdirSync(path.dirname(getConfigPath()), { recursive: true });
  fs.writeFileSync(getConfigPath(), JSON.stringify(config, null, 2), 'utf8');
}

function findBinary(name) {
  const candidates = process.platform === 'win32'
    ? [
        `${process.env.LOCALAPPDATA || ''}\\Microsoft\\WinGet\\Links\\${name}.exe`,
        `${process.env.USERPROFILE || ''}\\scoop\\shims\\${name}.exe`,
        `C:\\scrcpy\\${name}.exe`,
        `C:\\platform-tools\\${name}.exe`,
      ]
    : [
        `/opt/homebrew/bin/${name}`,
        `/usr/local/bin/${name}`,
        `/usr/bin/${name}`,
      ];
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return process.platform === 'win32' ? `${name}.exe` : name;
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

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow({ showImmediately: true });
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function applyLoginItemSetting(enabled) {
  if (!app.isPackaged) {
    return { ok: true, requiresPackaged: true, launchAtLogin: Boolean(enabled) };
  }
  try {
    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled),
      openAsHidden: true,
      args: ['--hidden'],
    });
    return { ok: true, requiresPackaged: false, launchAtLogin: Boolean(enabled) };
  } catch (err) {
    return { ok: false, error: err.message, launchAtLogin: Boolean(enabled) };
  }
}

function setKeepAwakeState(enabled) {
  if (enabled) {
    if (keepAwakeId === null) {
      keepAwakeId = powerSaveBlocker.start('prevent-app-suspension');
    }
  } else if (keepAwakeId !== null) {
    try { powerSaveBlocker.stop(keepAwakeId); } catch {}
    keepAwakeId = null;
  }
  updateTrayMenu();
  emitToRenderer('connect:settings-changed', { keepAwake: keepAwakeId !== null });
  return keepAwakeId !== null;
}

function getTrayIcon() {
  const roundedPath = path.join(__dirname, '..', 'public', 'droidlink-tray-icon.png');
  const fallbackPath = path.join(__dirname, '..', 'public', 'droidlink-logo.png');
  const iconPath = fs.existsSync(roundedPath) ? roundedPath : fallbackPath;
  if (fs.existsSync(iconPath)) {
    const img = nativeImage.createFromPath(iconPath);
    if (!img.isEmpty()) {
      return img.resize({ width: 18, height: 18, quality: 'best' });
    }
  }
  return nativeImage.createEmpty();
}

function updateTrayMenu() {
  if (!tray) return;
  const connected = wsServer ? wsServer.isConnected() : false;
  const deviceCount = wsServer ? wsServer.listDevices().length : 0;
  const statusLabel = connected
    ? `Connected (${deviceCount} phone${deviceCount === 1 ? '' : 's'})`
    : 'Waiting for phone…';
  const relayLabel = relayStatus?.connected ? 'Remote: Online' : 'Remote: Off';

  tray.setToolTip(`DroidLink — ${statusLabel}`);
  const menu = Menu.buildFromTemplate([
    { label: 'Open DroidLink', click: () => showMainWindow() },
    { type: 'separator' },
    { label: statusLabel, enabled: false },
    { label: relayLabel, enabled: false },
    { type: 'separator' },
    {
      label: 'Keep Mac Awake',
      type: 'checkbox',
      checked: keepAwakeId !== null,
      click: (item) => {
        setKeepAwakeState(item.checked);
      },
    },
    {
      label: 'Auto-Start at Login',
      type: 'checkbox',
      checked: appConfig ? appConfig.launchAtLogin !== false : true,
      click: (item) => {
        if (!appConfig) return;
        appConfig.launchAtLogin = item.checked;
        saveConfig(appConfig);
        applyLoginItemSetting(appConfig.launchAtLogin);
        updateTrayMenu();
        emitToRenderer('connect:settings-changed', { launchAtLogin: appConfig.launchAtLogin });
      },
    },
    {
      label: 'Open Downloads/DroidLink',
      click: () => {
        const saveDir = path.join(app.getPath('downloads'), 'DroidLink');
        fs.mkdirSync(saveDir, { recursive: true });
        shell.openPath(saveDir);
      },
    },
    { type: 'separator' },
    {
      label: 'Quit DroidLink',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function createTray() {
  if (tray) return;
  try {
    tray = new Tray(getTrayIcon());
    tray.on('double-click', () => showMainWindow());
    updateTrayMenu();
  } catch {
    tray = null;
  }
}

function createWindow({ showImmediately = true } = {}) {
  const dockIconPath = path.join(__dirname, '..', 'public', 'droidlink-dock-icon.png');
  const fallbackIconPath = path.join(__dirname, '..', 'public', 'droidlink-logo.png');
  const iconPath = fs.existsSync(dockIconPath) ? dockIconPath : fallbackIconPath;
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 780,
    minWidth: 940,
    minHeight: 640,
    show: showImmediately,
    backgroundColor: '#EDE0FB',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Only override the Dock icon during dev — packaged DroidLink.app uses its native rounded icon.icns!
  if (process.platform === 'darwin' && !app.isPackaged && app.dock && fs.existsSync(iconPath)) {
    try {
      app.dock.setIcon(iconPath);
    } catch {
      // ignore
    }
  }

  const isDev = !app.isPackaged && process.env.NODE_ENV === 'development';
  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  // Keep running quietly in Menu Bar when user clicks the red close button
  mainWindow.on('close', (event) => {
    const keepInTray = appConfig ? appConfig.minimizeToTray !== false : true;
    if (!isQuitting && keepInTray) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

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
      ? [{
          label: 'DroidLink',
          submenu: [
            { role: 'about' },
            { type: 'separator' },
            { role: 'hide' },
            { role: 'hideOthers' },
            { role: 'unhide' },
            { type: 'separator' },
            {
              label: 'Hide to Menu Bar',
              accelerator: 'Command+Q',
              click: () => {
                if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
              },
            },
            {
              label: 'Quit DroidLink Completely',
              click: () => {
                isQuitting = true;
                app.quit();
              },
            },
          ],
        }]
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
  if (!gotSingleInstanceLock) return;
  const config = loadOrCreateConfig();
  appConfig = config;
  applyLoginItemSetting(config.launchAtLogin !== false);

  wsServer = new ConnectWSServer({
    token: config.token,
    desktopName: config.desktopName,
    port: config.port,
    relayUrl: config.relayUrl,
    deviceNames: config.deviceNames,
    onVideoFrame: (buf) => {
      if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isLoading()) return;
      emitToRenderer('connect:video', buf);
    },
    onEvent: (event) => {
      // Handle remote Mac-access requests directly in Electron main process (works over LAN & E2EE Relay!)
      if (event.type === 'mac_files_list_req') {
        const targetId = event.deviceId;
        if (!config.allowRemoteFiles) {
          wsServer.send(
            'mac_files_list',
            { allowed: false, entries: [], path: '', shortcuts: [], error: 'Remote Mac file access is turned OFF on your Mac.' },
            targetId
          );
          return;
        }
        const listing = listMacFolder(event.payload?.path || '');
        wsServer.send('mac_files_list', listing, targetId);
        return;
      }

      if (event.type === 'mac_clipboard_req') {
        const targetId = event.deviceId;
        wsServer.send('mac_clipboard', { text: clipboard.readText() || '' }, targetId);
        return;
      }

      if (event.type === 'mac_image_preview_req') {
        const targetId = event.deviceId;
        if (!config.allowRemoteFiles) {
          wsServer.send('mac_image_preview', { ok: false, error: 'Remote Mac file access is turned OFF on your Mac.' }, targetId);
          return;
        }
        createMacImagePreview(event.payload?.path || '').then((res) => {
          wsServer.send('mac_image_preview', res, targetId);
        });
        return;
      }

      if (event.type === 'mac_video_preview_req') {
        const targetId = event.deviceId;
        if (!config.allowRemoteFiles) {
          wsServer.send('mac_video_preview', { ok: false, error: 'Remote Mac file access is turned OFF on your Mac.' }, targetId);
          return;
        }
        const entry = wsServer.clients.get(targetId);
        if (entry?.transport !== 'lan') {
          wsServer.send('mac_video_preview', { ok: false, error: 'Live video streaming works on Wi-Fi or Tailscale — tap Save to download on 5G.' }, targetId);
          return;
        }
        const fullPath = resolveSafeHomePath(event.payload?.path || '');
        if (!fullPath || !fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
          wsServer.send('mac_video_preview', { ok: false, error: 'Video not found' }, targetId);
          return;
        }
        try {
          const offer = fileServer.registerOffer(fullPath, { keepAlive: true });
          wsServer.send('mac_video_preview', {
            ok: true,
            transferId: offer.transferId,
            name: offer.name,
            size: offer.size,
            mimeType: offer.mimeType,
            port: FILE_PORT,
          }, targetId);
        } catch (err) {
          wsServer.send('mac_video_preview', { ok: false, error: err.message }, targetId);
        }
        return;
      }

      if (event.type === 'mac_status_req') {
        const targetId = event.deviceId;
        getMacBatteryInfo().then((batt) => {
          wsServer.send('mac_status', {
            name: config.desktopName,
            awake: keepAwakeId !== null,
            allowRemoteFiles: config.allowRemoteFiles,
            ...batt,
          }, targetId);
        });
        return;
      }

      if (event.type === 'mac_file_get_req') {
        const targetId = event.deviceId;
        if (!config.allowRemoteFiles) {
          wsServer.send('mac_file_error', { error: 'Remote Mac file access is turned OFF on your Mac.' }, targetId);
          return;
        }
        const fullPath = resolveSafeHomePath(event.payload?.path || '');
        if (!fullPath || !fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
          wsServer.send('mac_file_error', { error: 'File not found or inaccessible' }, targetId);
          return;
        }
        const entry = wsServer.clients.get(targetId);
        if (entry?.transport === 'lan') {
          try {
            const offer = fileServer.registerOffer(fullPath);
            emitToRenderer('connect:file-progress', {
              transferId: offer.transferId,
              name: offer.name,
              direction: 'to_phone',
              transferred: 0,
              total: offer.size,
              done: false,
            });
            wsServer.send('file_offer', {
              transferId: offer.transferId,
              name: offer.name,
              size: offer.size,
              mimeType: offer.mimeType,
              port: FILE_PORT,
            }, targetId);
          } catch (err) {
            wsServer.send('mac_file_error', { error: err.message }, targetId);
          }
        } else {
          // Over E2EE Relay (5G / away from home): stream AES-256-GCM encrypted 96 KB chunks
          const stat = fs.statSync(fullPath);
          const MAX_RELAY_BYTES = 30 * 1024 * 1024;
          if (stat.size > MAX_RELAY_BYTES) {
            wsServer.send('mac_file_error', { error: 'File exceeds 30 MB relay limit — connect via Wi-Fi or Tailscale for larger files.' }, targetId);
            return;
          }
          const name = path.basename(fullPath);
          const mimeType = guessMime(name);
          const transferId = crypto.randomUUID();
          const CHUNK_SIZE = 96 * 1024;
          const totalChunks = Math.max(1, Math.ceil(stat.size / CHUNK_SIZE));
          const fd = fs.openSync(fullPath, 'r');
          let index = 0;
          let sentBytes = 0;

          const sendNext = () => {
            try {
              const buf = Buffer.alloc(CHUNK_SIZE);
              const bytesRead = fs.readSync(fd, buf, 0, CHUNK_SIZE, index * CHUNK_SIZE);
              const slice = buf.subarray(0, bytesRead);
              sentBytes += bytesRead;
              const isLast = index >= totalChunks - 1 || bytesRead === 0;
              wsServer.send('mac_file_chunk', {
                transferId,
                name,
                mimeType,
                size: stat.size,
                index,
                totalChunks,
                data: slice.toString('base64'),
                done: isLast,
              }, targetId);
              emitToRenderer('connect:file-progress', {
                transferId,
                name,
                direction: 'to_phone',
                transferred: sentBytes,
                total: stat.size,
                done: isLast,
              });
              index += 1;
              if (!isLast) {
                setTimeout(sendNext, 25);
              } else {
                fs.closeSync(fd);
              }
            } catch (err) {
              try { fs.closeSync(fd); } catch {}
              wsServer.send('mac_file_error', { error: err.message }, targetId);
            }
          };
          sendNext();
        }
        return;
      }

      if (event.type === 'phone_file_chunk') {
        const p = event.payload || {};
        const transferId = String(p.transferId || '');
        if (!transferId) return;
        const saveDir = path.join(app.getPath('downloads'), 'DroidLink');
        fs.mkdirSync(saveDir, { recursive: true });
        try {
          let entry = incomingRelayUploads.get(transferId);
          if (!entry || p.index === 0) {
            const safeName = path
              .basename(String(p.name || `phone_${Date.now()}`))
              .replace(/[^a-zA-Z0-9._()\- ]/g, '_')
              .trim() || `phone_${Date.now()}`;
            const ext = path.extname(safeName);
            const base = path.basename(safeName, ext);
            let dest = path.join(saveDir, safeName);
            let i = 1;
            while (fs.existsSync(dest)) {
              dest = path.join(saveDir, `${base} (${i})${ext}`);
              i += 1;
            }
            entry = { destPath: dest, name: path.basename(dest), received: 0, total: Number(p.size) || 0 };
            incomingRelayUploads.set(transferId, entry);
          }
          if (p.data) {
            const chunkBuf = Buffer.from(String(p.data), 'base64');
            fs.appendFileSync(entry.destPath, chunkBuf);
            entry.received += chunkBuf.length;
          }
          if (p.done) {
            incomingRelayUploads.delete(transferId);
            emitToRenderer('connect:file-progress', {
              transferId,
              name: entry.name,
              direction: 'to_mac',
              transferred: entry.received,
              total: Math.max(entry.total, entry.received),
              done: true,
              savedPath: entry.destPath,
            });
          } else {
            emitToRenderer('connect:file-progress', {
              transferId,
              name: entry.name,
              direction: 'to_mac',
              transferred: entry.received,
              total: Math.max(entry.total, entry.received),
              done: false,
            });
          }
        } catch (err) {
          const bad = incomingRelayUploads.get(transferId);
          incomingRelayUploads.delete(transferId);
          if (bad?.destPath && fs.existsSync(bad.destPath)) {
            try { fs.unlinkSync(bad.destPath); } catch {}
          }
          emitToRenderer('connect:file-progress', {
            transferId,
            name: bad?.name || String(p.name || 'file'),
            direction: 'to_mac',
            transferred: bad?.received || 0,
            total: Number(p.size) || 0,
            done: true,
            error: err.message,
          });
        }
        return;
      }

      emitToRenderer('connect:event', event);

      // Fire native macOS alerts for live incoming items
      if (event.type === 'sms_received') {
        const sender = event.payload.contactName || event.payload.address || 'SMS';
        const otp = event.payload.otpCode;
        showNativeNotification({
          title: otp ? `OTP ${otp} — ${sender}` : `SMS from ${sender}`,
          body: otp ? `Click to copy ${otp}\n${event.payload.body}` : event.payload.body,
          otpCode: otp,
        });
      } else if (event.type === 'call_state' && event.payload.state === 'ringing') {
        const now = Date.now();
        // Deduplicate when both PHONE_STATE and CATEGORY_CALL fire for the same ring
        if (now - lastRingingAlertAt > 4000) {
          lastRingingAlertAt = now;
          showNativeNotification({
            title: 'Incoming Call',
            body: event.payload.contactName || event.payload.number || 'Incoming SIM call',
          });
        }
      } else if (event.type === 'call_state' && event.payload.state === 'idle') {
        lastRingingAlertAt = 0;
      } else if (event.type === 'pair_request') {
        showNativeNotification({
          title: 'DroidLink Pairing Request',
          body: `${event.payload.deviceName || 'Android Phone'} on Wi-Fi wants to connect.`,
        });
      } else if (event.type === 'notification_posted') {
        const otp = event.payload.otpCode || undefined;
        showNativeNotification({
          title: otp
            ? `OTP ${otp} — ${event.payload.appName || 'Phone'}`
            : `${event.payload.appName || 'Phone'}: ${event.payload.title || ''}`.trim(),
          body: otp
            ? `Click to copy ${otp}\n${event.payload.text || event.payload.fullText || ''}`
            : event.payload.text || event.payload.fullText || '',
          otpCode: otp,
        });
      }
    },
    onStatusChange: (status) => {
      updateTrayMenu();
      pairCodeRelay?.sync();
      emitToRenderer('connect:status', status);
    },
  });

  wsServer.start();

  fileServer = new DroidLinkFileServer({
    getToken: () => config.token,
    downloadsDir: app.getPath('downloads'),
    onProgress: (progress) => {
      emitToRenderer('connect:file-progress', progress);
    },
  });
  fileServer.start();

  relayClient = new RelayClient({
    getToken: () => config.token,
    getRelayUrl: () => config.relayUrl,
    onMessage: (deviceId, msg, sendFn) => wsServer.handleRelayMessage(deviceId, msg, sendFn),
    onBinary: (deviceId, buf) => wsServer.handleRelayBinary(deviceId, buf),
    onPeerDisconnected: (deviceId) => wsServer.handleRelayDisconnect(deviceId),
    onStatus: (st) => {
      relayStatus = st;
      updateTrayMenu();
      emitToRenderer('connect:relay-status', st);
    },
  });
  pairCodeRelay = new PairCodeRelayListener({
    getRelayUrl: () => config.relayUrl,
    getPairCodeState: () => wsServer.getPairCodeState(),
    getPairingPayload: () => wsServer.getPairingPayloadForClient(),
    onClaimed: ({ deviceName, transport }) => {
      emitToRenderer('connect:event', {
        type: 'pair_code_used',
        timestamp: Date.now(),
        payload: { deviceName, transport },
      });
    },
    onInvalidAttempt: () => {
      wsServer.recordPairCodeInvalidAttempt();
      pairCodeRelay?.sync();
    },
  });
  if (config.relayUrl) {
    relayClient.start();
    pairCodeRelay.sync();
  }

  installAppMenu();
  createTray();
  const openedHidden =
    process.argv.includes('--hidden') ||
    (process.platform === 'darwin' && app.getLoginItemSettings().wasOpenedAsHidden);
  createWindow({ showImmediately: !openedHidden });

  function offerFilesToPhone(filePaths) {
    if (!wsServer.client || wsServer.client.readyState !== 1) {
      return { ok: false, error: 'Phone is not connected' };
    }
    const offered = [];
    const errors = [];
    for (const filePath of filePaths) {
      try {
        const offer = fileServer.registerOffer(filePath);
        emitToRenderer('connect:file-progress', {
          transferId: offer.transferId,
          name: offer.name,
          direction: 'to_phone',
          transferred: 0,
          total: offer.size,
          done: false,
        });
        wsServer.send('file_offer', {
          transferId: offer.transferId,
          name: offer.name,
          size: offer.size,
          mimeType: offer.mimeType,
          port: FILE_PORT,
        });
        offered.push({ transferId: offer.transferId, name: offer.name, size: offer.size });
      } catch (err) {
        errors.push(`${path.basename(String(filePath))}: ${err.message}`);
      }
    }
    if (!offered.length) {
      return { ok: false, error: errors[0] || 'No valid files selected' };
    }
    return { ok: true, files: offered, errors };
  }

  // IPC Handlers — strictly scoped bridge between React UI and OS/WebSocket
  ipcMain.handle('connect:get-status', () => ({
    connected: wsServer.isConnected(),
    activeDeviceId: wsServer.activeDeviceId,
    clientInfo: wsServer.clientInfo,
    devices: wsServer.listDevices(),
    pairing: wsServer.getPairingInfo(),
    relayStatus,
    keepAwake: keepAwakeId !== null,
    allowRemoteFiles: config.allowRemoteFiles,
    launchAtLogin: config.launchAtLogin !== false,
    isPackaged: app.isPackaged,
    scrcpyRunning: Boolean(scrcpyProc),
    filePort: FILE_PORT,
  }));

  ipcMain.handle('connect:set-keep-awake', (_evt, enabled) => {
    const next = setKeepAwakeState(Boolean(enabled));
    return { ok: true, keepAwake: next };
  });

  ipcMain.handle('connect:set-launch-at-login', (_evt, enabled) => {
    config.launchAtLogin = Boolean(enabled);
    saveConfig(config);
    const res = applyLoginItemSetting(config.launchAtLogin);
    updateTrayMenu();
    emitToRenderer('connect:settings-changed', { launchAtLogin: config.launchAtLogin });
    return res;
  });

  ipcMain.handle('connect:set-allow-mac-files', (_evt, allowed) => {
    config.allowRemoteFiles = Boolean(allowed);
    saveConfig(config);
    return { ok: true, allowRemoteFiles: config.allowRemoteFiles };
  });

  ipcMain.handle('connect:open-privacy-settings', async () => {
    if (process.platform === 'darwin') {
      await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_FilesAndFolders');
    }
    return { ok: true };
  });

  ipcMain.handle('connect:select-device', (_evt, deviceId) => {
    return wsServer.selectDevice(String(deviceId || ''));
  });

  ipcMain.handle('connect:set-desktop-name', (_evt, newName) => {
    const res = wsServer.setDesktopName(newName);
    if (res.ok) {
      config.desktopName = res.name;
      saveConfig(config);
    }
    return res;
  });

  ipcMain.handle('connect:rename-device', (_evt, { deviceId, name }) => {
    const res = wsServer.setDeviceNickname(String(deviceId || ''), name);
    if (res.ok) {
      config.deviceNames = res.deviceNames;
      saveConfig(config);
    }
    return res;
  });

  ipcMain.handle('connect:set-relay-url', (_evt, rawUrl) => {
    let clean = String(rawUrl || '').trim().replace(/\/+$/, '');
    if (/^https:\/\//i.test(clean)) clean = clean.replace(/^https:\/\//i, 'wss://');
    else if (/^http:\/\//i.test(clean)) clean = clean.replace(/^http:\/\//i, 'ws://');
    else if (clean && !/^wss?:\/\//i.test(clean)) clean = `wss://${clean}`;
    if (clean && !/^wss?:\/\/[^\s/]+/i.test(clean)) {
      return { ok: false, error: 'Enter a valid relay URL (e.g. wss://droidlink-cznf.onrender.com)' };
    }
    config.relayUrl = clean;
    config.customRelaySet = true;
    saveConfig(config);
    wsServer.setRelayUrl(clean);
    if (clean) {
      relayClient.reconnect();
      pairCodeRelay?.sync();
    } else {
      relayClient.stop();
      pairCodeRelay?.stop();
    }
    return { ok: true, relayUrl: clean, pairing: wsServer.getPairingInfo() };
  });

  ipcMain.handle('connect:rotate-pair-code', () => {
    const res = wsServer.rotatePairCode();
    pairCodeRelay?.sync();
    return res.pairing;
  });

  ipcMain.handle('connect:rotate-token', () => {
    const newToken = crypto.randomBytes(24).toString('hex');
    config.token = newToken;
    saveConfig(config);
    wsServer.setToken(newToken);
    if (config.relayUrl) relayClient.reconnect();
    return wsServer.getPairingInfo();
  });

  ipcMain.handle('connect:send-command', (_evt, { type, payload }) => {
    return wsServer.send(type, payload);
  });

  ipcMain.handle('connect:copy-text', (_evt, text) => {
    clipboard.writeText(String(text ?? ''));
    return { ok: true };
  });

  ipcMain.handle('connect:read-clipboard', () => {
    return clipboard.readText() || '';
  });

  ipcMain.handle('connect:respond-pair', (_evt, { requestId, allow }) => {
    return wsServer.respondToPairRequest(requestId, Boolean(allow));
  });

  ipcMain.handle('connect:save-file', (_evt, { name, base64 }) => {
    try {
      const safeName = path
        .basename(String(name || `droidlink_${Date.now()}.jpg`))
        .replace(/[^a-zA-Z0-9._()\- ]/g, '_');
      const downloadsDir = path.join(app.getPath('downloads'), 'DroidLink');
      fs.mkdirSync(downloadsDir, { recursive: true });
      const ext = path.extname(safeName);
      const base = path.basename(safeName, ext);
      let dest = path.join(downloadsDir, safeName);
      let i = 1;
      while (fs.existsSync(dest)) {
        dest = path.join(downloadsDir, `${base} (${i})${ext}`);
        i += 1;
      }
      fs.writeFileSync(dest, Buffer.from(String(base64 || ''), 'base64'));
      return { ok: true, path: dest, fileName: path.basename(dest) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('connect:reveal-file', (_evt, filePath) => {
    try {
      const target = String(filePath || '');
      if (target && fs.existsSync(target)) {
        shell.showItemInFolder(target);
        return { ok: true };
      }
      const saveDir = path.join(app.getPath('downloads'), 'DroidLink');
      fs.mkdirSync(saveDir, { recursive: true });
      shell.openPath(saveDir);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('connect:send-file-dialog', async () => {
    if (!wsServer.client || wsServer.client.readyState !== 1) {
      return { ok: false, error: 'Phone is not connected' };
    }
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Send Files to Android Phone',
      properties: ['openFile', 'multiSelections'],
    });
    if (result.canceled || !result.filePaths.length) {
      return { ok: false, canceled: true };
    }
    return offerFilesToPhone(result.filePaths);
  });

  ipcMain.handle('connect:send-file-paths', (_evt, filePaths) => {
    const paths = Array.isArray(filePaths) ? filePaths.filter((p) => typeof p === 'string' && p.length > 0) : [];
    if (!paths.length) return { ok: false, error: 'No files dropped' };
    return offerFilesToPhone(paths);
  });

  ipcMain.handle('connect:open-downloads', async () => {
    try {
      const saveDir = path.join(app.getPath('downloads'), 'DroidLink');
      fs.mkdirSync(saveDir, { recursive: true });
      const err = await shell.openPath(saveDir);
      if (err) {
        shell.showItemInFolder(saveDir);
        return { ok: false, error: err, path: saveDir };
      }
      return { ok: true, path: saveDir };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('connect:start-video-preview', (_evt, { name, mimeType }) => {
    if (!fileServer) return { ok: false, error: 'File server not running' };
    const info = fileServer.registerPreview(name, mimeType);
    return { ok: true, ...info, port: FILE_PORT };
  });

  ipcMain.handle('connect:save-video-preview', (_evt, streamId) => {
    if (!fileServer) return { ok: false, error: 'File server not running' };
    return fileServer.savePreviewToDownloads(String(streamId || ''));
  });

  ipcMain.handle('connect:release-video-preview', (_evt, streamId) => {
    if (fileServer) fileServer.releasePreview(String(streamId || ''));
    return { ok: true };
  });

  ipcMain.handle('connect:open-external', async (_evt, rawUrl) => {
    const urlStr = String(rawUrl || '').trim();
    if (!/^https?:\/\//i.test(urlStr)) {
      return { ok: false, error: 'Only http/https links are allowed' };
    }
    try {
      await shell.openExternal(urlStr);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('connect:locate-mac-ip', async () => {
    try {
      const res = await fetch('https://ipwho.is/');
      const data = await res.json();
      if (!data?.success || typeof data.latitude !== 'number' || typeof data.longitude !== 'number') {
        return { ok: false, error: data?.message || 'Could not resolve IP location' };
      }
      return {
        ok: true,
        lat: data.latitude,
        lng: data.longitude,
        accuracy: 2000,
        provider: 'ip-approx',
        city: data.city || '',
        timestamp: Date.now(),
      };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('connect:check-tools', () => {
    const adbPath = findBinary('adb');
    const scrcpyPath = findBinary('scrcpy');
    return {
      adb: fs.existsSync(adbPath),
      scrcpy: fs.existsSync(scrcpyPath),
      adbPath,
      scrcpyPath,
    };
  });

  ipcMain.handle('connect:adb-discover', async () => {
    const adbPath = findBinary('adb');
    const run = (args) =>
      new Promise((resolve) => {
        execFile(adbPath, args, { timeout: 6000 }, (_err, stdout) => resolve(stdout || ''));
      });

    const [mdnsOut, devicesOut] = await Promise.all([
      run(['mdns', 'services']),
      run(['devices', '-l']),
    ]);

    const discovered = [];
    for (const line of mdnsOut.split('\n')) {
      const m = line.trim().match(/^(\S+)\s+(_adb-tls-(?:connect|pairing)\._tcp)\s+(\S+:\d+)$/);
      if (m) {
        discovered.push({
          name: m[1],
          kind: m[2].includes('pairing') ? 'pairing' : 'connect',
          endpoint: m[3],
        });
      }
    }

    const devices = [];
    for (const line of devicesOut.split('\n').slice(1)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const parts = trimmed.split(/\s+/);
      const serial = parts[0];
      const state = parts[1];
      const modelMatch = trimmed.match(/model:(\S+)/);
      if (serial && state) {
        devices.push({
          serial,
          state,
          model: modelMatch ? modelMatch[1] : serial,
        });
      }
    }

    return { ok: true, discovered, devices };
  });

  ipcMain.handle('connect:adb-pair', async (_evt, { endpoint, code }) => {
    const ep = String(endpoint || '').trim();
    const pin = String(code || '').trim();
    if (!/^[a-zA-Z0-9._-]+:\d{2,5}$/.test(ep)) {
      return { ok: false, error: 'Use pairing IP:PORT (e.g. 192.168.1.3:35835)' };
    }
    if (!/^\d{6}$/.test(pin)) {
      return { ok: false, error: 'Enter the 6-digit pairing code shown on your phone' };
    }
    const adbPath = findBinary('adb');
    return new Promise((resolve) => {
      execFile(adbPath, ['pair', ep, pin], { timeout: 15000 }, (err, stdout, stderr) => {
        const out = `${stdout || ''}\n${stderr || ''}`.trim();
        if (err && !/successfully paired/i.test(out)) {
          resolve({ ok: false, error: out || err.message });
          return;
        }
        resolve({
          ok: /successfully paired/i.test(out),
          output: out,
          error: /successfully paired/i.test(out) ? null : out,
        });
      });
    });
  });

  ipcMain.handle('connect:adb-connect', async (_evt, endpoint) => {
    const trimmed = String(endpoint || '').trim();
    if (!/^[a-zA-Z0-9._-]+:\d{2,5}$/.test(trimmed)) {
      return { ok: false, error: 'Use format IP:PORT (e.g. 192.168.1.3:44855)' };
    }
    const adbPath = findBinary('adb');
    return new Promise((resolve) => {
      execFile(adbPath, ['connect', trimmed], { timeout: 10000 }, (err, stdout, stderr) => {
        if (err) {
          resolve({ ok: false, error: stderr?.trim() || err.message });
          return;
        }
        const out = (stdout || '').trim();
        const ok = /connected to/i.test(out) && !/failed/i.test(out);
        resolve({ ok, output: out, error: ok ? null : out });
      });
    });
  });

  ipcMain.handle('connect:stop-scrcpy', () => {
    if (!scrcpyProc) return { ok: true, running: false };
    try {
      scrcpyProc.kill('SIGTERM');
    } catch {
      // ignore
    }
    scrcpyProc = null;
    emitToRenderer('connect:scrcpy', { running: false });
    return { ok: true, running: false };
  });

  ipcMain.handle('connect:launch-scrcpy', async (_evt, options = {}) => {
    const scrcpyPath = findBinary('scrcpy');
    if (!fs.existsSync(scrcpyPath)) {
      return {
        ok: false,
        error: 'scrcpy is not installed yet. Run: brew install scrcpy',
      };
    }

    if (scrcpyProc) {
      return { ok: true, alreadyRunning: true };
    }

    // Auto-select the first online IP:PORT device (avoids ambiguity when mDNS alias is also listed).
    // If none is connected yet, try auto-discovering via `adb mdns services` and connecting.
    const adbPath = findBinary('adb');
    const runAdb = (adbArgs, timeout = 5000) =>
      new Promise((resolve) => {
        execFile(adbPath, adbArgs, { timeout }, (_err, stdout) => resolve(stdout || ''));
      });

    let serial = options.serial && typeof options.serial === 'string' ? options.serial.trim() : '';
    if (!serial) {
      let devicesOut = await runAdb(['devices']);
      let online = devicesOut
        .split('\n')
        .slice(1)
        .map((l) => l.trim().split(/\s+/))
        .filter((parts) => parts[0] && parts[1] === 'device')
        .map((parts) => parts[0]);

      if (online.length === 0) {
        const mdnsOut = await runAdb(['mdns', 'services']);
        const match = mdnsOut.match(/_adb-tls-connect\._tcp\s+(\S+:\d+)/);
        if (match) {
          await runAdb(['connect', match[1]], 8000);
          devicesOut = await runAdb(['devices']);
          online = devicesOut
            .split('\n')
            .slice(1)
            .map((l) => l.trim().split(/\s+/))
            .filter((parts) => parts[0] && parts[1] === 'device')
            .map((parts) => parts[0]);
        }
      }

      serial = online.find((s) => /^\d+\.\d+\.\d+\.\d+:\d+$/.test(s)) || online[0] || '';
    }

    if (!serial && !options.tcpip) {
      return {
        ok: false,
        error:
          'No phone connected to adb. Turn ON Wireless Debugging on your phone (or plug in USB), then try again.',
      };
    }

    const args = ['--window-title=DroidLink — Android Screen', '--shortcut-mod=lsuper'];
    if (options.turnScreenOff) {
      args.push('--turn-screen-off');
    }
    if (serial) {
      args.push('-s', serial);
    } else if (options.tcpip) {
      args.push('--tcpip');
    }

    try {
      let stderrBuf = '';
      scrcpyProc = spawn(scrcpyPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
      scrcpyProc.stderr?.on('data', (chunk) => {
        stderrBuf = (stderrBuf + chunk.toString('utf8')).slice(-600);
      });
      emitToRenderer('connect:scrcpy', { running: true });
      scrcpyProc.on('exit', (code) => {
        const lastLine = stderrBuf.trim().split('\n').filter(Boolean).pop();
        scrcpyProc = null;
        emitToRenderer('connect:scrcpy', {
          running: false,
          error: code && code !== 0 ? lastLine || `scrcpy exited with code ${code}` : undefined,
        });
      });
      scrcpyProc.on('error', (err) => {
        scrcpyProc = null;
        emitToRenderer('connect:scrcpy', { running: false, error: err.message });
      });
      return { ok: true };
    } catch (err) {
      scrcpyProc = null;
      return { ok: false, error: err.message };
    }
  });

  app.on('activate', () => {
    showMainWindow();
  });

  // Never block macOS logout/restart/shutdown
  if (powerMonitor) {
    powerMonitor.on('shutdown', () => {
      isQuitting = true;
    });
  }
});

app.on('before-quit', (event) => {
  const keepInTray = appConfig ? appConfig.minimizeToTray !== false : true;
  if (!isQuitting && keepInTray && tray) {
    event.preventDefault();
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
    return;
  }
  isQuitting = true;
  if (scrcpyProc) {
    try {
      scrcpyProc.kill();
    } catch {
      // ignore
    }
  }
  if (keepAwakeId !== null) {
    try { powerSaveBlocker.stop(keepAwakeId); } catch {}
    keepAwakeId = null;
  }
  if (pairCodeRelay) pairCodeRelay.stop();
  if (relayClient) relayClient.stop();
  if (fileServer) fileServer.stop();
  if (wsServer) wsServer.stop();
});

app.on('window-all-closed', () => {
  // Keep alive in Menu Bar tray on macOS; quit on other platforms only when no tray exists
  if (process.platform !== 'darwin' && !tray) app.quit();
});
