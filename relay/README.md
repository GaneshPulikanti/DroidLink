# DroidLink E2EE Relay

Tiny, stateless, **zero-knowledge** WebSocket relay so your Mac and Android phones work across **different networks (Jio/Airtel 5G, college Wi-Fi, anywhere)** with **zero extra apps** (no Tailscale needed).

## How Privacy Works
- Devices join a room identified by `SHA-256("droidlink-room-v1:" + token)`. The relay **never sees** your raw pairing token.
- Every message and frame is encrypted on-device with **AES-256-GCM** (`SHA-256("droidlink-e2ee-v1:" + token)`).
- Supports **1 desktop + multiple phones simultaneously**.
- On the same Wi-Fi, DroidLink still connects **directly over local LAN** (100% offline, relay never touched).

## Run Locally
```bash
cd relay
npm install
npm start
```

## Deploy Free (pick one)
- **Fly.io:** `cd relay && fly launch && fly deploy`
- **Render:** Create a new *Web Service* pointing at `relay/` (build: `npm install`, start: `npm start`)
- **Railway:** Deploy the `relay/` directory (auto-detects Dockerfile)

Copy the resulting `wss://...` URL into **DroidLink Mac → Pair Phone → Built-in E2EE Relay URL** and re-scan your QR code once (or reconnect on Wi-Fi so the phone picks it up automatically).
