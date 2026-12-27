const { contextBridge, ipcRenderer, webUtils } = require('electron');

// Safe, typed bridge exposed as window.connectAPI in React
contextBridge.exposeInMainWorld('connectAPI', {
  getStatus: () => ipcRenderer.invoke('connect:get-status'),
  selectDevice: (deviceId) => ipcRenderer.invoke('connect:select-device', deviceId),
  setDesktopName: (name) => ipcRenderer.invoke('connect:set-desktop-name', name),
  renameDevice: (deviceId, name) => ipcRenderer.invoke('connect:rename-device', { deviceId, name }),
  setRelayUrl: (url) => ipcRenderer.invoke('connect:set-relay-url', url),
  setKeepAwake: (enabled) => ipcRenderer.invoke('connect:set-keep-awake', enabled),
  setLaunchAtLogin: (enabled) => ipcRenderer.invoke('connect:set-launch-at-login', enabled),
  setAllowMacFiles: (allowed) => ipcRenderer.invoke('connect:set-allow-mac-files', allowed),
  openPrivacySettings: () => ipcRenderer.invoke('connect:open-privacy-settings'),
  rotateToken: () => ipcRenderer.invoke('connect:rotate-token'),
  rotatePairCode: () => ipcRenderer.invoke('connect:rotate-pair-code'),
  sendCommand: (type, payload) => ipcRenderer.invoke('connect:send-command', { type, payload }),
  copyText: (text) => ipcRenderer.invoke('connect:copy-text', text),
  readClipboard: () => ipcRenderer.invoke('connect:read-clipboard'),
  respondPair: (requestId, allow) => ipcRenderer.invoke('connect:respond-pair', { requestId, allow }),
  saveFile: (name, base64) => ipcRenderer.invoke('connect:save-file', { name, base64 }),
  revealFile: (filePath) => ipcRenderer.invoke('connect:reveal-file', filePath),
  sendFileDialog: () => ipcRenderer.invoke('connect:send-file-dialog'),
  sendFilePaths: (paths) => ipcRenderer.invoke('connect:send-file-paths', paths),
  openDownloads: () => ipcRenderer.invoke('connect:open-downloads'),
  startVideoPreview: (name, mimeType) => ipcRenderer.invoke('connect:start-video-preview', { name, mimeType }),
  saveVideoPreview: (streamId) => ipcRenderer.invoke('connect:save-video-preview', streamId),
  releaseVideoPreview: (streamId) => ipcRenderer.invoke('connect:release-video-preview', streamId),
  openExternal: (url) => ipcRenderer.invoke('connect:open-external', url),
  locateMacIp: () => ipcRenderer.invoke('connect:locate-mac-ip'),
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return file?.path || '';
    }
  },
  checkTools: () => ipcRenderer.invoke('connect:check-tools'),
  adbDiscover: () => ipcRenderer.invoke('connect:adb-discover'),
  adbPair: (endpoint, code) => ipcRenderer.invoke('connect:adb-pair', { endpoint, code }),
  adbConnect: (endpoint) => ipcRenderer.invoke('connect:adb-connect', endpoint),
  launchScrcpy: (options) => ipcRenderer.invoke('connect:launch-scrcpy', options),
  stopScrcpy: () => ipcRenderer.invoke('connect:stop-scrcpy'),

  onEvent: (callback) => {
    const handler = (_evt, data) => callback(data);
    ipcRenderer.on('connect:event', handler);
    return () => ipcRenderer.removeListener('connect:event', handler);
  },
  onStatus: (callback) => {
    const handler = (_evt, data) => callback(data);
    ipcRenderer.on('connect:status', handler);
    return () => ipcRenderer.removeListener('connect:status', handler);
  },
  onScrcpy: (callback) => {
    const handler = (_evt, data) => callback(data);
    ipcRenderer.on('connect:scrcpy', handler);
    return () => ipcRenderer.removeListener('connect:scrcpy', handler);
  },
  onVideoFrame: (callback) => {
    const handler = (_evt, buf) => callback(buf);
    ipcRenderer.on('connect:video', handler);
    return () => ipcRenderer.removeListener('connect:video', handler);
  },
  onFileProgress: (callback) => {
    const handler = (_evt, data) => callback(data);
    ipcRenderer.on('connect:file-progress', handler);
    return () => ipcRenderer.removeListener('connect:file-progress', handler);
  },
  onRelayStatus: (callback) => {
    const handler = (_evt, data) => callback(data);
    ipcRenderer.on('connect:relay-status', handler);
    return () => ipcRenderer.removeListener('connect:relay-status', handler);
  },
  onSettingsChanged: (callback) => {
    const handler = (_evt, data) => callback(data);
    ipcRenderer.on('connect:settings-changed', handler);
    return () => ipcRenderer.removeListener('connect:settings-changed', handler);
  },
});
