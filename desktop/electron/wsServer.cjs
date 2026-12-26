const crypto = require('node:crypto');
const dgram = require('node:dgram');
const os = require('node:os');
const { WebSocketServer } = require('ws');

const DEFAULT_PORT = 8765;
const DISCOVERY_PORT = 8766;
const DISCOVERY_PROBE = 'DROIDLINK_DISCOVER_V1';

function isPrivateOrTailscaleIp(ip) {
  if (!ip) return false;
  if (ip === '127.0.0.1' || ip === '::1') return true;
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return false;
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // Tailscale CGNAT
  return false;
}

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
    this.udp = null;
    this.client = null;
    this.clientInfo = null;
    this.pingTimer = null;
    this.pendingPairs = new Map();
    this.desktopId = crypto.createHash('sha256').update(`${desktopName}:${os.hostname()}`).digest('hex').slice(0, 12);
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
      this._startDiscoveryBeacon();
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
          if (msg.type === 'pair_request' && isPrivateOrTailscaleIp(remoteIp)) {
            clearTimeout(authTimeout);
            const requestId = crypto.randomUUID();
            const info = {
              requestId,
              deviceName: msg.payload?.deviceName || 'Android Phone',
              deviceModel: msg.payload?.deviceModel || '',
              androidVersion: msg.payload?.androidVersion || '',
              remoteIp,
              requestedAt: Date.now(),
            };
            const expiry = setTimeout(() => {
              if (this.pendingPairs.has(requestId)) {
                this.pendingPairs.delete(requestId);
                try {
                  socket.close(4004, 'Pair request expired');
                } catch {
                  // ignore
                }
              }
            }, 45000);
            this.pendingPairs.set(requestId, { socket, info, expiry, markAuthenticated: () => { authenticated = true; } });
            socket.once('close', () => {
              const entry = this.pendingPairs.get(requestId);
              if (entry) {
                clearTimeout(entry.expiry);
                this.pendingPairs.delete(requestId);
              }
            });
            this.onEvent({
              type: 'pair_request',
              timestamp: Date.now(),
              payload: info,
            });
            return;
          }

          if (msg.type === 'auth' && safeTokenEqual(msg.payload?.token, this.token)) {
            authenticated = true;
            clearTimeout(authTimeout);
            this._acceptAuthenticatedSocket(socket, {
              deviceName: msg.payload.deviceName || 'Android Phone',
              deviceModel: msg.payload.deviceModel || '',
              androidVersion: msg.payload.androidVersion || '',
              remoteIp,
              connectedAt: Date.now(),
            }, false);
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

  _acceptAuthenticatedSocket(socket, info, sendPairPayload) {
    if (this.client && this.client !== socket) {
      try {
        this.client.close(4002, 'Replaced by new connection');
      } catch {
        // ignore
      }
    }

    this.client = socket;
    this.clientInfo = info;

    if (sendPairPayload) {
      const pairing = this.getPairingInfo();
      const altHosts = (pairing.addresses || [])
        .map((a) => a.address)
        .filter((addr) => addr && addr !== pairing.host);
      this._sendRaw(socket, {
        type: 'pair_approved',
        timestamp: Date.now(),
        payload: {
          host: pairing.host,
          altHosts,
          port: pairing.port,
          token: pairing.token,
          name: pairing.name,
        },
      });
    } else {
      this._sendRaw(socket, {
        type: 'auth_ok',
        timestamp: Date.now(),
        payload: { desktopName: this.desktopName },
      });
    }

    this._sendRaw(socket, {
      type: 'request_sync',
      timestamp: Date.now(),
      payload: {},
    });

    this._emitStatus();
  }

  respondToPairRequest(requestId, allow) {
    const entry = this.pendingPairs.get(requestId);
    if (!entry) return { ok: false, error: 'Request expired or already handled' };
    clearTimeout(entry.expiry);
    this.pendingPairs.delete(requestId);

    if (!allow) {
      this._sendRaw(entry.socket, {
        type: 'pair_rejected',
        timestamp: Date.now(),
        payload: { reason: 'Declined on desktop' },
      });
      try {
        entry.socket.close(4005, 'Declined');
      } catch {
        // ignore
      }
      return { ok: true, allowed: false };
    }

    entry.markAuthenticated();
    this._acceptAuthenticatedSocket(
      entry.socket,
      {
        deviceName: entry.info.deviceName,
        deviceModel: entry.info.deviceModel,
        androidVersion: entry.info.androidVersion,
        remoteIp: entry.info.remoteIp,
        connectedAt: Date.now(),
      },
      true
    );
    return { ok: true, allowed: true };
  }

  _startDiscoveryBeacon() {
    if (this.udp) return;
    try {
      const udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      udp.on('error', () => {
        // Non-fatal if port 8766 is unavailable
      });
      udp.on('message', (msg, rinfo) => {
        const text = msg.toString('utf8').trim();
        if (text !== DISCOVERY_PROBE) return;
        const pairing = this.getPairingInfo();
        const altHosts = (pairing.addresses || [])
          .map((a) => a.address)
          .filter((addr) => addr && addr !== pairing.host);
        // Never broadcast the secret pairing token over UDP!
        const reply = JSON.stringify({
          type: 'droidlink_beacon',
          id: this.desktopId,
          name: this.desktopName,
          host: pairing.host,
          altHosts,
          port: this.port,
        });
        udp.send(Buffer.from(reply, 'utf8'), rinfo.port, rinfo.address);
      });
      udp.bind(DISCOVERY_PORT, '0.0.0.0');
      this.udp = udp;
    } catch {
      // ignore
    }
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
    if (this.udp) {
      try {
        this.udp.close();
      } catch {
        // ignore
      }
      this.udp = null;
    }
    for (const entry of this.pendingPairs.values()) {
      clearTimeout(entry.expiry);
    }
    this.pendingPairs.clear();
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
