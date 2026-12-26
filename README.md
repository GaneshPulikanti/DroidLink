# DroidLink — Phone Link for Mac (and Windows) + Android

A local-first, zero-cloud, zero-subscription bridge between your **Mac (or Windows)** and your **Android phone** (tested design for **Oppo F19 Pro / ColorOS** and newer Android versions).

## Folder Structure

```text
DroidLink/
├── assets/          # Brand logo & shared media assets (droidlink-logo.png)
├── shared/          # Shared JSON WebSocket protocol docs (PROTOCOL.md, protocol.json)
├── desktop/         # Electron + React + Vite + ws desktop app (macOS & Windows)
└── android/         # Kotlin + Jetpack Compose + OkHttp companion app (open in Android Studio)
```

## 1. Run the Desktop App (Mac)

```bash
cd desktop
npm install
npm run dev
```

You can click **Try Demo Mode** in the bottom-left sidebar to immediately test:
- SMS conversations & **1-click OTP Copy**
- Live notifications feed
- Incoming/active call banner & SIM dialer
- QR Pairing code & token regeneration
- Screen Control (`scrcpy` launcher)

## 2. Optional: Enable Full Screen Mirroring & Mouse/Keyboard Control

Install `scrcpy` once:

```bash
brew install scrcpy
```

On your Oppo F19 Pro:
1. Enable **Developer Options** → **Wireless Debugging** (Android 11+).
2. In **DroidLink → Screen Control**, enter the `IP:PORT` shown on your phone and click **Connect**, then **Launch Phone Screen**.

*(Tip: Install free **Tailscale** on both your Mac and Android to use the same setup from anywhere over the internet.)*

## 3. Build & Install the Android App (Oppo F19 Pro / Android)

1. Open **Android Studio** → **Open** → select the `android/` folder.
2. Let Gradle sync (Android Studio uses its bundled JDK 17/21 automatically).
3. Connect your phone via USB (or Wireless Debugging) and click **Run ▶** to install **DroidLink**.
4. Inside the Android app, tap the 3 setup buttons:
   1. **Grant SMS, Call & Camera Permissions**
   2. **Enable Notification Access**
   3. **Allow Background Activity (ColorOS)** — and lock the app in Recents so Oppo doesn't kill the connection.
5. Tap **Scan Mac Pairing QR Code** and point your phone at the QR code in the Mac app!

## Learning Map

- **Protocol & JSON messaging:** [PROTOCOL.md](shared/PROTOCOL.md)
- **WebSocket server + OTP parser + token auth:** `desktop/electron/wsServer.cjs`
- **Electron security bridge (`contextBridge`):** `desktop/electron/preload.cjs` & `desktop/electron/main.cjs`
- **React UI (state, effects, memoization, split layouts):** `desktop/src/App.jsx`
- **Android WebSocket client:** `android/app/src/main/java/com/ganesh/connect/net/ConnectSocketClient.kt`
- **Background service + SIM SMS/call control:** `android/app/src/main/java/com/ganesh/connect/service/ConnectForegroundService.kt`
- **Jetpack Compose UI (React's twin on Android!):** `android/app/src/main/java/com/ganesh/connect/MainActivity.kt`
- **Custom fox mascot & vertical QR scanner:** `android/app/src/main/java/com/ganesh/connect/ui/FoxMascot.kt` & `PortraitScanActivity.kt`
- **Auto-start on boot:** `android/app/src/main/java/com/ganesh/connect/service/BootReceiver.kt`
