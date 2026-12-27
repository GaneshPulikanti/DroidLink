const crypto = require('node:crypto');
const WebSocket = require('ws');

function deriveRoomId(token) {
  return crypto.createHash('sha256').update(`droidlink-room-v1:${token}`).digest('hex').slice(0, 32);
}

function deriveKey(token) {
  return crypto.createHash('sha256').update(`droidlink-e2ee-v1:${token}`).digest();
}

function encryptJson(key, obj) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(obj), 'utf8');
  const ct = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
  return JSON.stringify({
    e2ee: 1,
    iv: iv.toString('base64'),
    ct: ct.toString('base64'),
  });
}

function decryptJson(key, rawText) {
  const env = JSON.parse(rawText);
  if (!env || !env.e2ee || !env.iv || !env.ct) return null;
  const iv = Buffer.from(env.iv, 'base64');
  const data = Buffer.from(env.ct, 'base64');
  const tag = data.subarray(data.length - 16);
  const ct = data.subarray(0, data.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ct), decipher.final()]);
  return JSON.parse(plain.toString('utf8'));
}

function decryptBinary(key, buf) {
  if (!Buffer.isBuffer(buf) || buf.length <= 28) return null;
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(buf.length - 16);
  const ct = buf.subarray(12, buf.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]);
}

/**
 * Outbound End-to-End Encrypted Relay client for Mac.
 * Only activates when the user sets a Relay URL (e.g. wss://droidlink-relay.fly.dev).
 * All traffic is AES-256-GCM encrypted before leaving the Mac — the relay is zero-knowledge.
 */
class RelayClient {
  constructor({ getToken, getRelayUrl, onMessage, onBinary, onPeerDisconnected, onStatus }) {
    this.getToken = getToken;
    this.getRelayUrl = getRelayUrl;
    this.onMessage = onMessage;
    this.onBinary = onBinary;
    this.onPeerDisconnected = onPeerDisconnected;
    this.onStatus = onStatus;
    this.ws = null;
    this.timer = null;
    this.stopped = false;
    this.connected = false;
  }

  start() {
    this.stopped = false;
    this._connect();
  }

  reconnect() {
    this._closeSocket();
    this._clearTimer();
    this.stopped = false;
    this._connect();
  }

  _connect() {
    let rawUrl = String(this.getRelayUrl() || '').trim().replace(/\/+$/, '');
    if (/^https:\/\//i.test(rawUrl)) rawUrl = rawUrl.replace(/^https:\/\//i, 'wss://');
    else if (/^http:\/\//i.test(rawUrl)) rawUrl = rawUrl.replace(/^http:\/\//i, 'ws://');
    const token = String(this.getToken() || '').trim();
    if (!rawUrl || !token || this.stopped) {
      this._setStatus(false, rawUrl ? 'Missing token' : 'Off');
      return;
    }

    const roomId = deriveRoomId(token);
    const key = deriveKey(token);
    const sep = rawUrl.includes('?') ? '&' : '?';
    const wsUrl = `${rawUrl}${sep}room=${encodeURIComponent(roomId)}&role=desktop`;

    this._setStatus(false, 'Connecting...');
    let socket;
    try {
      socket = new WebSocket(wsUrl);
    } catch (err) {
      this._setStatus(false, err.message);
      this._scheduleRetry();
      return;
    }

    this.ws = socket;

    socket.on('open', () => {
      if (socket !== this.ws) return;
      this._setStatus(true, 'Connected (E2EE)');
    });

    socket.on('message', (raw, isBinary) => {
      if (socket !== this.ws) return;
      try {
        if (isBinary) {
          // Binary relay frame: [1B idLen][deviceId utf8][AES-GCM payload]
          const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
          const idLen = buf.readUInt8(0);
          const deviceId = buf.subarray(1, 1 + idLen).toString('utf8');
          const plain = decryptBinary(key, buf.subarray(1 + idLen));
          if (plain) this.onBinary?.(deviceId, plain);
          return;
        }
        const wrapper = JSON.parse(raw.toString('utf8'));
        if (wrapper.relay === 'peer_left' && wrapper.deviceId) {
          this.onPeerDisconnected?.(wrapper.deviceId);
          return;
        }
        if (wrapper.relay === 'data' && wrapper.payload) {
          const msg = decryptJson(key, wrapper.payload);
          if (msg) {
            this.onMessage?.(wrapper.deviceId, msg, (outObj) => {
              this.sendToDevice(wrapper.deviceId, outObj);
            });
          }
        }
      } catch {
        // Ignore invalid/unauthentic packet
      }
    });

    socket.on('close', () => {
      if (socket !== this.ws) return;
      this.ws = null;
      this._setStatus(false, 'Reconnecting...');
      this._scheduleRetry();
    });

    socket.on('error', () => {
      // close handler retries cleanly
    });
  }

  sendToDevice(deviceId, obj) {
    if (!this.ws || this.ws.readyState !== 1) return false;
    const token = String(this.getToken() || '').trim();
    if (!token) return false;
    const key = deriveKey(token);
    const enc = encryptJson(key, obj);
    this.ws.send(JSON.stringify({ relay: 'to_phone', deviceId, payload: enc }));
    return true;
  }

  _setStatus(ok, text) {
    this.connected = ok;
    this.onStatus?.({ connected: ok, status: text });
  }

  _scheduleRetry() {
    if (this.stopped) return;
    this._clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      this._connect();
    }, 5000);
    this.timer.unref?.();
  }

  _clearTimer() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  _closeSocket() {
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      try {
        old.close();
      } catch {
        // ignore
      }
    }
  }

  stop() {
    this.stopped = true;
    this._clearTimer();
    this._closeSocket();
    this._setStatus(false, 'Off');
  }
}

module.exports = { RelayClient, deriveRoomId, deriveKey };
