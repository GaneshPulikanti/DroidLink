# DroidLink

A local-first, **zero-cloud** Phone Link–style bridge for **macOS / Windows + Android**, built with Electron, React, Vite, Kotlin, and Jetpack Compose.

## Features
- **Works 100% Offline** over local Wi-Fi or phone hotspot (zero internet needed).
- **Multi-Phone Hub** — Connect 2+ Android phones simultaneously with a sidebar Phone Switcher (`LAN` / `Relay` badges).
- **Built-in Zero-Knowledge E2EE Relay (`relay/`)** — Optional AES-256-GCM relay so your Mac and phones stay connected across **5G / any Wi-Fi worldwide** with **zero extra apps** (no Tailscale required). Local Wi-Fi always takes priority whenever both devices are home.
- **SMS, OTPs & Contacts** — Live SMS inbox, one-click OTP copy, phone contact autocomplete, and Dual-SIM selection for both SMS and calls.
- **SIM Calls & Audio Controls** — Place, answer, reject, and hang up calls remotely with Earpiece / Speaker / Bluetooth / Mute controls.
- **Notifications & Quick Reply** — Expandable notifications (full email text + email OTP extraction) and inline Quick Reply via Android `RemoteInput`.
- **Layered Music Player** — Static album cover art, live progress scrubber, play/pause/skip, and remote volume controls.
- **Photos & Videos Galleries** — Fast 1600px EXIF-oriented HD previews with trackpad **pinch-zoom**, **Prev/Next arrows**, **infinite scroll**, multi-select batch downloads, and a built-in streaming **Video Player** with seeking.
- **High-Speed File Sharing (Port `8767`)** — Raw binary streaming (multi-GB capable, drag-and-drop, live progress bars, `Show in Finder`), plus automatic **AES-256-GCM chunked relay transfer** when away on 5G.
- **Phone Files Browser** — Browse `All Storage`, `Downloads`, `Documents`, `Videos`, and `Audio` remotely from your Mac.
- **Remote Mac Files Browser (`⌘ Mac` tab)** — Browse Mac `Home`, `Desktop`, `Documents`, `Downloads`, `Pictures`, `Movies`, and `Music` from your phone, pull Mac clipboard, see Mac battery/charging, and toggle **`Keep Mac Awake`** mode.
- **Dual-Mode Screen Control**
  - **Standard Mode (No Developer Options):** Hardware H.264 mirroring (`MediaProjection` → WebCodecs) + live app audio + queued touch/long-press/trackpad scroll + **1-tap `Pause Touch Control (For Banking / UPI Apps)`**.
  - **Pro Screen-Off Mode (`scrcpy -S`):** Physical OLED screen off with keyboard & passcode support via Wireless Debugging.
- **Live Both-Device Location Map** — Interactive Leaflet + OpenStreetMap map with pins, accuracy rings, distance, Last Known Location, and `Find My Phone` alarm.
- **Custom Device Renaming** — Rename your Mac and each connected phone with live sync across both apps.

## Repository Structure
- `desktop/` — Electron + React + Vite app (macOS & Windows)
- `android/` — Kotlin + Jetpack Compose companion app
- `relay/` — Standalone stateless zero-knowledge E2EE WebSocket relay (deployable on Fly.io / Render / Railway)

## Running Locally
### Desktop (Mac / Windows)
```bash
cd desktop
npm install
npm run dev
```

### Android
Open `android/` in Android Studio (JDK 17+) and run on your phone, or build via Gradle:
```bash
gradle -p android assembleDebug
```

### Optional E2EE Relay (Different Networks / 5G)
See [relay/README.md](relay/README.md).
