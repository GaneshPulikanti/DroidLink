const crypto = require('node:crypto');
const dgram = require('node:dgram');
const os = require('node:os');
const { WebSocketServer } = require('ws');

const DEFAULT_PORT = 8765;
const DISCOVERY_PORT = 8766;
const DISCOVERY_PROBE = 'DROIDLINK_DISCOVER_V1';
const PAIR_CODE_TTL_MS = 10 * 60 * 1000;
const PAIR_CODE_MAX_ATTEMPTS = 8;

function generatePairCode() {
  return String(crypto.randomInt(100000, 1000000));
}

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

function getLocalAddresses() {
  const nets = os.networkInterfaces();
  const wifi = [];
  const tailscale = [];
  const others = [];

  for (const [name, addrs] of Object.entries(nets)) {
    for (const addr of addrs || []) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      const octets = addr.address.split('.').map(Number);
      const isTailscale = octets[0] === 100 && octets[1] >= 64 && octets[1] <= 127;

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

function extractOtpCode(body) {
  if (typeof body !== 'string' || !body.trim()) return null;
  const kwPattern = '(?:otp|one[- ]time\\s*(?:password|passcode|code)|authentication\\s*code|security\\s*code|verification\\s*code|2fa\\s*code|auth\\s*code|passcode|code|verification|verify|pin|login|2fa|two[- ]factor)';
  const kwRegex = new RegExp(kwPattern, 'i');
  if (!kwRegex.test(body)) return null;

  // 1) Google-style G-123456 code
  const gMatch = body.match(/\bG-(\d{4,8})\b/i);
  if (gMatch) return gMatch[1];

  // 2) Code directly AFTER keyword (e.g. "Your GitHub authentication code is 482913")
  const afterKw = new RegExp(`${kwPattern}\\s*(?:is|are|:|=|-|–|to|for)?\\s*(?:your|the|number|no\\.?|is|are|:|=|-|–)?\\s*(\\d{4,8})\\b`, 'i');
  const afterMatch = body.match(afterKw);
  if (afterMatch) return afterMatch[1];

  // 3) Code directly BEFORE keyword (e.g. "482913 is your GitHub authentication code")
  const beforeKw = new RegExp(`(?<!\\+)\\b(\\d{4,8})\\b\\s+(?:is\\s+(?:your|the)\\s+)?(?:[a-z]+\\s+){0,2}${kwPattern}`, 'i');
  const beforeMatch = body.match(beforeKw);
  if (beforeMatch) return beforeMatch[1];

  // 4) Fallback: closest valid number to keyword (skip years, currency amounts, phone/date fragments)
  const kwPositions = [...body.matchAll(new RegExp(kwPattern, 'gi'))].map((m) => m.index || 0);
  const candidates = [];
  for (const m of body.matchAll(/(?<![+\d/-])(\d{4,8})(?![\d/-])/g)) {
    const v = m[1];
    const num = Number(v);
    if (v.length === 4 && num >= 2020 && num <= 2035) continue;
    const before = body.slice(Math.max(0, (m.index || 0) - 6), m.index || 0);
    if (/(rs\.?|inr|₹|\$|€|£)\s*$/i.test(before)) continue;
    const dist = kwPositions.length
      ? Math.min(...kwPositions.map((kp) => Math.abs((m.index || 0) - kp)))
      : Number.MAX_SAFE_INTEGER;
    candidates.push({ v, dist, lenRank: v.length === 6 ? 0 : 1 });
  }
  candidates.sort((a, b) => a.lenRank - b.lenRank || a.dist - b.dist);
  return candidates[0]?.v || null;
}

function computeDeviceId(info, fallbackIp) {
  if (info?.deviceId && typeof info.deviceId === 'string' && info.deviceId.trim()) {
    return info.deviceId.trim().slice(0, 32);
  }
  const seed = `${info?.deviceName || 'Android'}:${info?.deviceModel || ''}:${fallbackIp || ''}`;
  return crypto.createHash('sha256').update(seed).digest('hex').slice(0, 12);
}

/**
 * Multi-phone WebSocket server supporting:
 * - Multiple simultaneously connected Android devices on local Wi-Fi / Tailscale
 * - Seamless attachment of remote devices coming through DroidLink's E2EE Relay
 * - Zero breaking changes for existing single-device callers (.client / .clientInfo)
 */
class ConnectWSServer {
  constructor({ token, desktopName, port = DEFAULT_PORT, relayUrl = '', deviceNames = {}, onEvent, onStatusChange, onVideoFrame }) {
    this.token = token;
    this.desktopName = desktopName;
    this.port = port;
    this.relayUrl = relayUrl || '';
    this.deviceNames = { ...(deviceNames || {}) };
    this.onEvent = onEvent;
    this.onStatusChange = onStatusChange;
    this.onVideoFrame = onVideoFrame;
    this.wss = null;
    this.udp = null;
    this.clients = new Map(); // deviceId -> { deviceId, socket?, sendFn?, closeFn?, info, transport }
    this.activeDeviceId = null;
    this.pingTimer = null;
    this.pendingPairs = new Map();
    this.desktopId = crypto.createHash('sha256').update(`${desktopName}:${os.hostname()}`).digest('hex').slice(0, 12);
    this.pairCode = generatePairCode();
    this.pairCodeExpiresAt = Date.now() + PAIR_CODE_TTL_MS;
    this.pairCodeAttempts = 0;
  }

  getPairCodeState() {
    if (!this.pairCode || Date.now() >= this.pairCodeExpiresAt) {
      this.pairCode = generatePairCode();
      this.pairCodeExpiresAt = Date.now() + PAIR_CODE_TTL_MS;
      this.pairCodeAttempts = 0;
    }
    return { code: this.pairCode, expiresAt: this.pairCodeExpiresAt };
  }

  rotatePairCode() {
    this.pairCode = generatePairCode();
    this.pairCodeExpiresAt = Date.now() + PAIR_CODE_TTL_MS;
    this.pairCodeAttempts = 0;
    this._emitStatus();
    return { code: this.pairCode, expiresAt: this.pairCodeExpiresAt, pairing: this.getPairingInfo() };
  }

  recordPairCodeInvalidAttempt() {
    this.pairCodeAttempts += 1;
    if (this.pairCodeAttempts >= PAIR_CODE_MAX_ATTEMPTS) {
      this.rotatePairCode();
      return true;
    }
    return false;
  }

  getPairingPayloadForClient() {
    const pairing = this.getPairingInfo();
    const altHosts = (pairing.addresses || [])
      .map((a) => a.address)
      .filter((addr) => addr && addr !== pairing.host);
    return {
      host: pairing.host,
      altHosts,
      port: pairing.port,
      token: pairing.token,
      name: pairing.name,
      relayUrl: pairing.relayUrl || '',
    };
  }

  _displayNameFor(deviceId, rawName) {
    const custom = this.deviceNames[deviceId];
    return (typeof custom === 'string' && custom.trim()) ? custom.trim() : (rawName || 'Android Phone');
  }

  setDesktopName(newName) {
    const clean = String(newName || '').trim().slice(0, 48);
    if (!clean) return { ok: false, error: 'Enter a non-empty Mac name' };
    this.desktopName = clean;
    for (const entry of this.clients.values()) {
      this._sendEntry(entry, {
        type: 'desktop_name',
        timestamp: Date.now(),
        payload: { name: clean },
      });
    }
    this._emitStatus();
    return { ok: true, name: clean, pairing: this.getPairingInfo() };
  }

  setDeviceNickname(deviceId, rawNick) {
    if (!deviceId) return { ok: false, error: 'Missing deviceId' };
    const clean = String(rawNick || '').trim().slice(0, 48);
    if (clean) {
      this.deviceNames[deviceId] = clean;
    } else {
      delete this.deviceNames[deviceId];
    }
    const entry = this.clients.get(deviceId);
    if (entry) {
      entry.info.deviceName = this._displayNameFor(deviceId, entry.info.rawDeviceName || entry.info.deviceName);
      this._sendEntry(entry, {
        type: 'set_device_name',
        timestamp: Date.now(),
        payload: { name: clean },
      });
    }
    this._emitStatus();
    return {
      ok: true,
      deviceId,
      name: entry ? entry.info.deviceName : clean,
      devices: this.listDevices(),
      deviceNames: { ...this.deviceNames },
    };
  }

  get client() {
    const active = this._getActiveEntry();
    if (!active) return null;
    if (active.socket) return active.socket;
    // Virtual relay device looks like an open socket to callers checking readyState === 1
    return { readyState: 1, __virtual: true };
  }

  get clientInfo() {
    return this._getActiveEntry()?.info || null;
  }

  _getActiveEntry() {
    if (this.activeDeviceId && this.clients.has(this.activeDeviceId)) {
      return this.clients.get(this.activeDeviceId);
    }
    const first = this.clients.values().next().value || null;
    if (first) this.activeDeviceId = first.deviceId;
    return first;
  }

  isConnected() {
    return this.clients.size > 0;
  }

  listDevices() {
    const activeId = this._getActiveEntry()?.deviceId || null;
    return [...this.clients.values()].map((e) => ({
      deviceId: e.deviceId,
      deviceName: this._displayNameFor(e.deviceId, e.info.rawDeviceName || e.info.deviceName),
      rawDeviceName: e.info.rawDeviceName || e.info.deviceName || 'Android Phone',
      deviceModel: e.info.deviceModel || '',
      androidVersion: e.info.androidVersion || '',
      remoteIp: e.info.remoteIp || '',
      transport: e.transport || 'lan',
      connectedAt: e.info.connectedAt || Date.now(),
      active: e.deviceId === activeId,
    }));
  }

  selectDevice(deviceId) {
    if (!this.clients.has(deviceId)) {
      return { ok: false, error: 'Device not connected' };
    }
    this.activeDeviceId = deviceId;
    const entry = this.clients.get(deviceId);
    this._sendEntry(entry, { type: 'request_sync', timestamp: Date.now(), payload: {} });
    this._emitStatus();
    return { ok: true, activeDeviceId: deviceId, clientInfo: entry.info };
  }

  setRelayUrl(url) {
    this.relayUrl = String(url || '').trim();
    this._emitStatus();
  }

  getPairingInfo() {
    const addrs = getLocalAddresses();
    const host = addrs[0]?.address || '127.0.0.1';
    const pc = this.getPairCodeState();
    return {
      host,
      port: this.port,
      token: this.token,
      name: this.desktopName,
      relayUrl: this.relayUrl,
      pairCode: pc.code,
      pairCodeExpiresAt: pc.expiresAt,
      addresses: addrs,
    };
  }

  setToken(newToken) {
    this.token = newToken;
    for (const entry of [...this.clients.values()]) {
      try {
        if (entry.socket) entry.socket.close(4001, 'Pairing token rotated');
        else entry.closeFn?.();
      } catch {
        // ignore
      }
    }
    this.clients.clear();
    this.activeDeviceId = null;
    this._emitStatus();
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
      try {
        req.socket.setNoDelay(true);
      } catch {
        // ignore
      }
      let authenticated = false;
      let boundDeviceId = null;
      const remoteIp = req.socket.remoteAddress?.replace(/^::ffff:/, '') || 'unknown';

      const authTimeout = setTimeout(() => {
        if (!authenticated) {
          socket.close(4000, 'Auth timeout');
        }
      }, 10000);

      socket.on('message', (raw, isBinary) => {
        if (isBinary) {
          if (authenticated && this.onVideoFrame && boundDeviceId === this._getActiveEntry()?.deviceId) {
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
          if (msg.type === 'pair_code_claim' && isPrivateOrTailscaleIp(remoteIp)) {
            clearTimeout(authTimeout);
            const submitted = String(msg.payload?.code || '').replace(/\D/g, '');
            const pc = this.getPairCodeState();
            if (submitted.length !== 6 || !safeTokenEqual(submitted, pc.code)) {
              const rotated = this.recordPairCodeInvalidAttempt();
              this._sendRaw(socket, {
                type: 'pair_rejected',
                timestamp: Date.now(),
                payload: { reason: rotated ? 'Too many tries — generated a new code on Mac' : 'Invalid pair code' },
              });
              socket.close(4003, 'Invalid pair code');
              return;
            }
            authenticated = true;
            const info = {
              deviceId: msg.payload?.deviceId || '',
              deviceName: msg.payload?.deviceName || 'Android Phone',
              deviceModel: msg.payload?.deviceModel || '',
              androidVersion: msg.payload?.androidVersion || '',
              remoteIp,
              connectedAt: Date.now(),
            };
            boundDeviceId = this._acceptAuthenticatedSocket(socket, info, true);
            this.onEvent({
              type: 'pair_code_used',
              timestamp: Date.now(),
              payload: { deviceName: info.deviceName, transport: 'lan' },
            });
            return;
          }

          if (msg.type === 'pair_request' && isPrivateOrTailscaleIp(remoteIp)) {
            clearTimeout(authTimeout);
            const requestId = crypto.randomUUID();
            const info = {
              requestId,
              deviceId: msg.payload?.deviceId || '',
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
            this.pendingPairs.set(requestId, {
              socket,
              info,
              expiry,
              markAuthenticated: (devId) => {
                authenticated = true;
                boundDeviceId = devId;
              },
            });
            socket.once('close', () => {
              const entry = this.pendingPairs.get(requestId);
              if (entry) {
                clearTimeout(entry.expiry);
                this.pendingPairs.delete(requestId);
              }
            });
            this.onEvent({ type: 'pair_request', timestamp: Date.now(), payload: info });
            return;
          }

          if (msg.type === 'auth' && safeTokenEqual(msg.payload?.token, this.token)) {
            authenticated = true;
            clearTimeout(authTimeout);
            const info = {
              deviceId: msg.payload.deviceId || '',
              deviceName: msg.payload.deviceName || 'Android Phone',
              deviceModel: msg.payload.deviceModel || '',
              androidVersion: msg.payload.androidVersion || '',
              remoteIp,
              connectedAt: Date.now(),
            };
            boundDeviceId = this._acceptAuthenticatedSocket(socket, info, false);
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

        if (msg.type === 'pong') {
          const entry = this.clients.get(boundDeviceId);
          if (entry) entry.lastSeenAt = Date.now();
          return;
        }
        const entry = this.clients.get(boundDeviceId);
        if (entry) entry.lastSeenAt = Date.now();
        this.handleDeviceMessage(boundDeviceId, msg);
      });

      socket.on('close', () => {
        clearTimeout(authTimeout);
        if (boundDeviceId) {
          const cur = this.clients.get(boundDeviceId);
          if (cur && cur.socket === socket) {
            this.clients.delete(boundDeviceId);
            if (this.activeDeviceId === boundDeviceId) {
              this.activeDeviceId = this.clients.keys().next().value || null;
            }
            this._emitStatus();
          }
        }
      });

      socket.on('error', () => {
        // close handler cleans up
      });
    });

    // Heartbeat keep-alive every 25s across all connected phones
    this.pingTimer = setInterval(() => {
      for (const entry of this.clients.values()) {
        if (entry.socket && entry.socket.readyState === 1) {
          this._sendRaw(entry.socket, { type: 'ping', timestamp: Date.now(), payload: {} });
        }
      }
    }, 25000);
  }

  /**
   * Registers/updates a phone connected over the built-in E2EE Relay.
   */
  handleRelayMessage(deviceId, rawMsg, sendFn) {
    if (!rawMsg || typeof rawMsg.type !== 'string') return;
    if (rawMsg.type === 'auth') {
      const id = computeDeviceId(rawMsg.payload, 'relay');
      const existing = this.clients.get(id);
      // Only prefer LAN if the LAN socket has genuinely been active in the last 12s!
      // Otherwise (phone switched Wi-Fi -> 5G), close the dead LAN socket and accept Relay immediately.
      const lanAliveRecently =
        existing &&
        existing.transport === 'lan' &&
        existing.socket?.readyState === 1 &&
        (Date.now() - (existing.lastSeenAt || 0) < 12000);
      if (lanAliveRecently) {
        return;
      }
      if (existing?.socket) {
        try { existing.socket.close(4002, 'Switched to Remote Relay'); } catch {}
      }
      const rawName = rawMsg.payload?.deviceName || 'Android Phone';
      const info = {
        deviceId: id,
        rawDeviceName: rawName,
        deviceName: this._displayNameFor(id, rawName),
        deviceModel: rawMsg.payload?.deviceModel || '',
        androidVersion: rawMsg.payload?.androidVersion || '',
        remoteIp: 'Remote',
        connectedAt: Date.now(),
      };
      this.clients.set(id, { deviceId: id, sendFn, info, transport: 'relay', lastSeenAt: Date.now() });
      if (!this.activeDeviceId) this.activeDeviceId = id;
      sendFn({ type: 'auth_ok', timestamp: Date.now(), payload: { desktopName: this.desktopName } });
      sendFn({ type: 'request_sync', timestamp: Date.now(), payload: {} });
      this._emitStatus();
      return;
    }

    const id = deviceId || this.activeDeviceId;
    if (!id || !this.clients.has(id)) return;
    const entry = this.clients.get(id);
    if (entry) entry.lastSeenAt = Date.now();
    this.handleDeviceMessage(id, rawMsg);
  }

  handleRelayDisconnect(deviceId) {
    const cur = this.clients.get(deviceId);
    if (cur && cur.transport === 'relay') {
      this.clients.delete(deviceId);
      if (this.activeDeviceId === deviceId) {
        this.activeDeviceId = this.clients.keys().next().value || null;
      }
      this._emitStatus();
    }
  }

  handleRelayBinary(deviceId, buf) {
    if (this.onVideoFrame && deviceId === this._getActiveEntry()?.deviceId) {
      this.onVideoFrame(buf);
    }
  }

  handleDeviceMessage(deviceId, msg) {
    if (msg.type === 'sms_received' && msg.payload) {
      const otp = extractOtpCode(msg.payload.body);
      if (otp) msg.payload.otpCode = otp;
    }
    if (msg.type === 'notification_posted' && msg.payload) {
      const title = String(msg.payload.title || '');
      const fullText = String(msg.payload.fullText || msg.payload.text || '');
      const isNumSender = /^\d+$/.test(title.replace(/[+\s()-]/g, ''));
      const otp = extractOtpCode(fullText) || (!isNumSender ? extractOtpCode(`${title}\n${fullText}`) : null);
      if (otp) msg.payload.otpCode = otp;
      else if (isNumSender && msg.payload.otpCode && msg.payload.otpCode === title.replace(/\D/g, '')) {
        msg.payload.otpCode = '';
      }
    }
    if (msg.type === 'device_status' && msg.payload) {
      const entry = this.clients.get(deviceId);
      const custom = this.deviceNames[deviceId];
      if (typeof custom === 'string' && custom.trim()) {
        msg.payload.deviceName = custom.trim();
      } else if (entry && msg.payload.deviceName) {
        entry.info.rawDeviceName = msg.payload.deviceName;
        entry.info.deviceName = msg.payload.deviceName;
      }
    }
    this.onEvent({
      type: msg.type,
      id: msg.id,
      deviceId,
      isActiveDevice: deviceId === this._getActiveEntry()?.deviceId,
      timestamp: msg.timestamp || Date.now(),
      payload: msg.payload || {},
    });
  }

  _acceptAuthenticatedSocket(socket, info, sendPairPayload) {
    const deviceId = computeDeviceId(info, info.remoteIp);
    const prev = this.clients.get(deviceId);
    if (prev && prev.socket && prev.socket !== socket) {
      try {
        prev.socket.close(4002, 'Replaced by new connection');
      } catch {
        // ignore
      }
    }

    const rawName = info.rawDeviceName || info.deviceName || 'Android Phone';
    const fullInfo = {
      ...info,
      deviceId,
      rawDeviceName: rawName,
      deviceName: this._displayNameFor(deviceId, rawName),
    };
    this.clients.set(deviceId, {
      deviceId,
      socket,
      info: fullInfo,
      transport: 'lan',
      lastSeenAt: Date.now(),
    });

    if (!this.activeDeviceId || !this.clients.has(this.activeDeviceId)) {
      this.activeDeviceId = deviceId;
    }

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
          relayUrl: pairing.relayUrl || '',
        },
      });
    } else {
      this._sendRaw(socket, {
        type: 'auth_ok',
        timestamp: Date.now(),
        payload: { desktopName: this.desktopName, deviceId },
      });
    }

    this._sendRaw(socket, { type: 'request_sync', timestamp: Date.now(), payload: {} });
    this._emitStatus();
    return deviceId;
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

    const devId = this._acceptAuthenticatedSocket(
      entry.socket,
      {
        deviceId: entry.info.deviceId,
        deviceName: entry.info.deviceName,
        deviceModel: entry.info.deviceModel,
        androidVersion: entry.info.androidVersion,
        remoteIp: entry.info.remoteIp,
        connectedAt: Date.now(),
      },
      true
    );
    entry.markAuthenticated(devId);
    this.activeDeviceId = devId;
    this._emitStatus();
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

  send(type, payload = {}, targetDeviceId = null) {
    const entry = targetDeviceId ? this.clients.get(targetDeviceId) : this._getActiveEntry();
    if (!entry) {
      return { ok: false, error: 'Phone is not connected' };
    }
    if (entry.socket && entry.socket.readyState !== 1) {
      return { ok: false, error: 'Phone is not connected' };
    }
    const id = crypto.randomUUID();
    this._sendEntry(entry, { type, id, timestamp: Date.now(), payload });
    return { ok: true, id, deviceId: entry.deviceId };
  }

  _sendEntry(entry, obj) {
    if (entry.socket) {
      this._sendRaw(entry.socket, obj);
    } else if (entry.sendFn) {
      entry.sendFn(obj);
    }
  }

  _sendRaw(socket, obj) {
    if (socket && socket.readyState === 1) {
      socket.send(JSON.stringify(obj));
    }
  }

  _emitStatus() {
    const active = this._getActiveEntry();
    this.onStatusChange({
      connected: Boolean(active),
      activeDeviceId: active?.deviceId || null,
      clientInfo: active?.info || null,
      devices: this.listDevices(),
      pairing: this.getPairingInfo(),
    });
  }

  stop() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    for (const entry of this.clients.values()) {
      try {
        if (entry.socket) entry.socket.close();
        else entry.closeFn?.();
      } catch {
        // ignore
      }
    }
    this.clients.clear();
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
