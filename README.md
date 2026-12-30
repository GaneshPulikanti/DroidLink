# DroidLink

A local-first, zero-cloud Phone Link bridge connecting **macOS** and **Android**. Stay linked over direct Wi-Fi with zero internet used — or seamlessly across mobile data and different Wi-Fi networks via a built-in zero-knowledge **AES-256-GCM** encrypted relay.

## Downloads
- **macOS (Apple Silicon — M1/M2/M3/M4):** [DroidLink-0.1.0-arm64.dmg](https://github.com/GaneshPulikanti/DroidLink/releases/download/v0.1.6/DroidLink-0.1.0-arm64.dmg)
- **Android (8.0+):** [DroidLink-0.1.6.apk](https://github.com/GaneshPulikanti/DroidLink/releases/download/v0.1.6/DroidLink-0.1.6.apk)
- **All Releases:** [GitHub Releases](https://github.com/GaneshPulikanti/DroidLink/releases/tag/v0.1.6)

## Key Features
- **Instant Pairing:** Scan the QR code or enter a **6-digit Pair Code** (works on Wi-Fi or mobile data)
- **Always-On & Auto-Reconnect:** Runs quietly in the macOS Menu Bar with silent auto-start on reboot; Android stays connected after swiping from Recents and automatically switches between Wi-Fi and Relay
- **SMS, OTPs & Contacts:** Live inbox, 1-click OTP copy, full phonebook search, and Dual-SIM calling & texting
- **Calls & Notifications:** Answer, decline, dial, mute, quick-reply to app notifications, and control synced music playback
- **Photos, Videos & Files:** Fast LAN file transfers (no size limit, drag & drop, batch download), pinch-zoom photo previews, and streaming video playback
- **Remote Mac Access:** Browse Desktop, Documents, and Downloads from your phone when away
- **Live Screen Control:** Hardware H.264 screen mirroring with remote touch, app audio, and 1-tap pause for banking/UPI apps *(optional Screen-Off Mode via `scrcpy` on Wi-Fi/USB)*
- **Live Location Map:** View both devices on an OpenStreetMap view with accuracy rings and `Find My Phone`
- **Multi-Phone & Custom Names:** Connect multiple phones at once and rename devices with live sync

## Quick Install

### macOS
1. Open `DroidLink-0.1.0-arm64.dmg` and drag **DroidLink** into **Applications**.
2. First launch only: **right-click DroidLink → Open** (or **System Settings → Privacy & Security → Open Anyway**).
3. *(Optional)* Grant **Desktop / Documents** under **System Settings → Privacy & Security → Files and Folders** to browse Mac files from your phone.

### Android
1. Install `DroidLink-0.1.6.apk`.
   - *Note:* Because the APK requests SMS, Call Log, Notification Access, and Accessibility permissions for full features, Google Play Protect may block manual sideloads. Install via `adb install -r DroidLink-0.1.6.apk`, or briefly pause **Play Store → Play Protect → Scan apps with Play Protect**, install, then turn it back ON.
2. *(One-time on Android 13/14)* Tap the greyed-out Notification / Remote Touch toggle once → **App Info → ⋮ → Allow restricted settings**.
3. Turn ON **Notification Access**, **Remote Touch Control** *(optional)*, **All Files Access** *(optional)*, and **Battery → Allow background activity**.
4. Open DroidLink on Mac → **Pair Phone** → scan the QR code or enter the **6-digit Pair Code**.

## Privacy & Security
- **Local-First:** Same Wi-Fi traffic stays 100% inside your local network.
- **Zero-Knowledge Relay:** Away traffic is **AES-256-GCM** encrypted on-device before leaving your phone or Mac; the relay only routes ciphertext by hashed room ID.
- **Sandboxed File Access:** Remote Mac browsing is strictly restricted to your home folder.

## Repository Structure
- `desktop/` — Electron + React + Vite app (macOS & Windows)
- `android/` — Kotlin + Jetpack Compose companion app
- `relay/` — Standalone stateless WebSocket relay (see [relay/README.md](relay/README.md))

## Run Locally

### Desktop
```bash
cd desktop
npm install
npm run dev
```

To build the macOS installer:
```bash
npm run dist:mac
```

### Android
Open `android/` in Android Studio (JDK 17+) or run:
```bash
gradle -p android assembleRelease
```
