const crypto = require('node:crypto');
const os = require('node:os');
const { WebSocketServer } = require('ws');

const DEFAULT_PORT = 8765;

/**
 * Finds the best local IPv4 address for phone <-> Mac pairing on Wi-Fi.
 * Prefers typical Wi-Fi interfaces (en0 / wlan0) and skips loopback/virtual.
 */
function getLocalAddresses() {
  const nets = os.networkInterfaces();
  const wifi = [];
  const tailscale = [];
  const others = [];

  for (const [name, addrs] of Object.entries(nets)) {
    for (const addr of addrs || []) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      // Tailscale assigns CGNAT addresses in 100.64.0.0/10 on utun* interfaces
      const octets = addr.address.split('.').map(Number);
      const isTailscale =
        octets[0] === 100 && octets[1] >= 64 && octets[1] <= 127;

      if (isTailscale) {
        tailscale.push({ name, address: addr.address, label: 'Tailscale (Anywhere)' });
      } else if (name === 'en0' || name.startsWith('wlan') || name.startsWith('wl')) {
        wifi.push({ name, address: addr.address, label: 'Wi-Fi (Local)' });
      } else {
        others.push({ name, address: addr.address, label: name });
      }
    }
  }

  return [...wifi, ...tailscale, ...others];
}

function safeTokenEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Lightweight regex to spot 4-to-8 digit OTP codes in incoming SMS messages.
 */
function extractOtpCode(body) {
  if (typeof body !== 'string') return null;
  if (!/(otp|code|verification|verify|pin|passcode|login)/i.test(body)) {
    return null;
  }
  const match = body.match(/\b(\d{4,8})\b/);
  return match ? match[1] : null;
}

class ConnectWSServer {
  constructor({ token, desktopName, port = DEFAULT_PORT, onEvent, onStatusChange, onVideoFrame }) {
    this.token = token;
    this.desktopName = desktopName;
    this.port = port;
    this.onEvent = onEvent;
    this.onStatusChange = onStatusChange;
    this.onVideoFrame = onVideoFrame;
    this.wss = null;
    this.client = null;
    this.clientInfo = null;
    this.pingTimer = null;
  }

  getPairingInfo() {
    const addrs = getLocalAddresses();
    const host = addrs[0]?.address || '127.0.0.1';
    return {
      host,
      port: this.port,
      token: this.token,
      name: this.desktopName,
      addresses: addrs,
    };
  }

  setToken(newToken) {
    this.token = newToken;
    // Disconnect current client when token is regenerated
    if (this.client) {
      try {
        this.client.close(4001, 'Pairing token rotated');
      } catch {
        // ignore
      }
      this.client = null;
      this.clientInfo = null;
      this._emitStatus();
    }
  }

  start() {
    if (this.wss) return;

    this.wss = new WebSocketServer({
      host: '0.0.0.0',
      port: this.port,
      perMessageDeflate: false,
    });

    this.wss.on('listening', () => {
      this._emitStatus();
    });

    this.wss.on('error', (err) => {
      this.onEvent({
        type: 'server_error',
        timestamp: Date.now(),
        payload: { message: err.message },
      });
    });

    this.wss.on('connection', (socket, req) => {
      // Disable Nagle's algorithm so video frames and touch inputs leave immediately
      try {
        req.socket.setNoDelay(true);
      } catch {
        // ignore
      }
      let authenticated = false;
      const remoteIp = req.socket.remoteAddress?.replace(/^::ffff:/, '') || 'unknown';

      const authTimeout = setTimeout(() => {
        if (!authenticated) {
          socket.close(4000, 'Auth timeout');
        }
      }, 10000);

      socket.on('message', (raw, isBinary) => {
        // Fast binary path for hardware H.264 screen mirror frames
        if (isBinary) {
          if (authenticated && this.onVideoFrame) {
            this.onVideoFrame(raw);
          }
          return;
        }

        let msg;
        try {
          msg = JSON.parse(raw.toString('utf8'));
        } catch {
          return;
        }

        if (!msg || typeof msg.type !== 'string') return;

        if (!authenticated) {
          if (msg.type === 'auth' && safeTokenEqual(msg.payload?.token, this.token)) {
            authenticated = true;
            clearTimeout(authTimeout);

            // Replace any stale socket from the same phone
            if (this.client && this.client !== socket) {
              try {
                this.client.close(4002, 'Replaced by new connection');
              } catch {
                // ignore
              }
            }

            this.client = socket;
            this.clientInfo = {
              deviceName: msg.payload.deviceName || 'Android Phone',
              deviceModel: msg.payload.deviceModel || '',
              androidVersion: msg.payload.androidVersion || '',
              remoteIp,
              connectedAt: Date.now(),
            };

            this._sendRaw(socket, {
              type: 'auth_ok',
              timestamp: Date.now(),
              payload: { desktopName: this.desktopName },
            });

            // Immediately request initial SMS, call log, and battery snapshot
            this._sendRaw(socket, {
              type: 'request_sync',
              timestamp: Date.now(),
              payload: {},
            });

            this._emitStatus();
          } else {
            this._sendRaw(socket, {
              type: 'auth_error',
              timestamp: Date.now(),
              payload: { reason: 'Invalid pairing token' },
            });
            socket.close(4003, 'Unauthorized');
          }
          return;
        }

        if (msg.type === 'pong') return;

        // Auto-extract OTP on desktop as a fallback even if Android didn't send it
        if (msg.type === 'sms_received' && msg.payload && !msg.payload.otpCode) {
          const otp = extractOtpCode(msg.payload.body);
          if (otp) msg.payload.otpCode = otp;
        }

        this.onEvent({
          type: msg.type,
          id: msg.id,
          timestamp: msg.timestamp || Date.now(),
          payload: msg.payload || {},
        });
      });

      socket.on('close', () => {
        clearTimeout(authTimeout);
        if (this.client === socket) {
          this.client = null;
          this.clientInfo = null;
          this._emitStatus();
        }
      });

      socket.on('error', () => {
        // close handler will clean up
      });
    });

    // Heartbeat keep-alive every 25s
    this.pingTimer = setInterval(() => {
      if (this.client && this.client.readyState === 1) {
        this._sendRaw(this.client, { type: 'ping', timestamp: Date.now(), payload: {} });
      }
    }, 25000);
  }

  send(type, payload = {}) {
    if (!this.client || this.client.readyState !== 1) {
      return { ok: false, error: 'Phone is not connected' };
    }
    const id = crypto.randomUUID();
    this._sendRaw(this.client, { type, id, timestamp: Date.now(), payload });
    return { ok: true, id };
  }

  _sendRaw(socket, obj) {
    if (socket && socket.readyState === 1) {
      socket.send(JSON.stringify(obj));
    }
  }

  _emitStatus() {
    this.onStatusChange({
      connected: Boolean(this.client && this.client.readyState === 1),
      clientInfo: this.clientInfo,
      pairing: this.getPairingInfo(),
    });
  }

  stop() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.client) {
      try {
        this.client.close();
      } catch {
        // ignore
      }
      this.client = null;
    }
    if (this.wss) {
      try {
        this.wss.close();
      } catch {
        // ignore
      }
      this.wss = null;
    }
  }
}

module.exports = { ConnectWSServer, DEFAULT_PORT, extractOtpCode };
