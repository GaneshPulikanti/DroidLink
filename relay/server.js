const http = require('node:http');
const { URL } = require('node:url');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT || 8080);

// roomId -> { desktop: WebSocket | null, phones: Map<deviceId, WebSocket> }
const rooms = new Map();

function getRoom(roomId) {
  let room = rooms.get(roomId);
  if (!room) {
    room = { desktop: null, phones: new Map() };
    rooms.set(roomId, room);
  }
  return room;
}

function cleanupRoom(roomId) {
  const room = rooms.get(roomId);
  if (room && !room.desktop && room.phones.size === 0) {
    rooms.delete(roomId);
  }
}

const server = http.createServer((req, res) => {
  if (req.url === '/health' || req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, service: 'droidlink-relay', activeRooms: rooms.size }));
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

const wss = new WebSocketServer({
  server,
  perMessageDeflate: false,
  maxPayload: 32 * 1024 * 1024,
});

/**
 * Stateless zero-knowledge router:
 * - Devices authenticate to rooms using a hashed roomId = SHA-256("droidlink-room-v1:" + token).
 * - All payloads are AES-256-GCM encrypted on-device before arriving here.
 * - Supports 1 desktop + multiple phones per room simultaneously.
 */
wss.on('connection', (socket, req) => {
  const parsed = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const roomId = (parsed.searchParams.get('room') || '').trim();
  const role = (parsed.searchParams.get('role') || '').trim();
  const deviceId = (parsed.searchParams.get('device') || 'phone').trim().slice(0, 32);

  if (!roomId || roomId.length < 16 || (role !== 'desktop' && role !== 'phone')) {
    socket.close(4000, 'Invalid room or role');
    return;
  }

  const room = getRoom(roomId);

  if (role === 'desktop') {
    if (room.desktop && room.desktop !== socket) {
      try {
        room.desktop.close(4002, 'Replaced');
      } catch {
        // ignore
      }
    }
    room.desktop = socket;
    // Notify any already-waiting phones in this room so they re-auth immediately
    for (const phoneWs of room.phones.values()) {
      if (phoneWs.readyState === 1) {
        try {
          phoneWs.send(JSON.stringify({ relay: 'desktop_online' }));
        } catch {
          // ignore
        }
      }
    }
  } else {
    const prev = room.phones.get(deviceId);
    if (prev && prev !== socket) {
      try {
        prev.close(4002, 'Replaced');
      } catch {
        // ignore
      }
    }
    room.phones.set(deviceId, socket);
  }

  socket.on('message', (raw, isBinary) => {
    const r = rooms.get(roomId);
    if (!r) return;

    if (role === 'phone') {
      if (!r.desktop || r.desktop.readyState !== 1) return;
      if (isBinary) {
        // Prepend [1B idLen][deviceId utf8] so desktop knows which phone sent the frame
        const idBuf = Buffer.from(deviceId, 'utf8');
        const payloadBuf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
        const frame = Buffer.concat([Buffer.from([idBuf.length]), idBuf, payloadBuf]);
        r.desktop.send(frame, { binary: true });
      } else {
        r.desktop.send(
          JSON.stringify({
            relay: 'data',
            deviceId,
            payload: raw.toString('utf8'),
          })
        );
      }
      return;
    }

    // From desktop -> route strictly to target phone inside the same encrypted room
    if (isBinary) return;
    let msg;
    try {
      msg = JSON.parse(raw.toString('utf8'));
    } catch {
      return;
    }
    if (msg.relay === 'to_phone' && msg.deviceId && msg.payload) {
      const target = r.phones.get(msg.deviceId);
      if (target && target.readyState === 1) {
        target.send(msg.payload);
      }
    }
  });

  socket.on('close', () => {
    const r = rooms.get(roomId);
    if (!r) return;
    if (role === 'desktop' && r.desktop === socket) {
      r.desktop = null;
    } else if (role === 'phone' && r.phones.get(deviceId) === socket) {
      r.phones.delete(deviceId);
      if (r.desktop && r.desktop.readyState === 1) {
        r.desktop.send(JSON.stringify({ relay: 'peer_left', deviceId }));
      }
    }
    cleanupRoom(roomId);
  });

  socket.on('error', () => {
    // close handler cleans up
  });
});

// Keep-alive ping every 30s (prevents free-tier proxies from idling sockets)
setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.readyState === 1) {
      try {
        ws.ping();
      } catch {
        // ignore
      }
    }
  }
}, 30000).unref?.();

server.listen(PORT, '0.0.0.0', () => {
  console.log(`DroidLink E2EE Relay listening on :${PORT}`);
});
