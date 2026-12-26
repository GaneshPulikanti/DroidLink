const { contextBridge, ipcRenderer } = require('electron');

// Safe, typed bridge exposed as window.connectAPI in React
contextBridge.exposeInMainWorld('connectAPI', {
  getStatus: () => ipcRenderer.invoke('connect:get-status'),
  rotateToken: () => ipcRenderer.invoke('connect:rotate-token'),
  sendCommand: (type, payload) => ipcRenderer.invoke('connect:send-command', { type, payload }),
  copyText: (text) => ipcRenderer.invoke('connect:copy-text', text),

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
  onVideoFrame: (callback) => {
    const handler = (_evt, buf) => callback(buf);
    ipcRenderer.on('connect:video', handler);
    return () => ipcRenderer.removeListener('connect:video', handler);
  },
});
