# Connect — Shared Message Protocol (v1)

Both the **Desktop app** (Electron + React + `ws`) and the **Android companion app** (Kotlin + OkHttp) communicate using newline-free **JSON messages over WebSocket** on your local Wi-Fi (or Tailscale VPN).

## Envelope

Every message has this shape:

```json
{
  "type": "message_type",
  "id": "optional-uuid",
  "timestamp": 1798276800000,
  "payload": {}
}
```

## Pairing & Authentication

1. Desktop starts a WebSocket server on `ws://<LOCAL_IP>:8765`.
2. Desktop generates a random pairing token (`token`) and renders a QR code containing:
   ```json
   { "host": "192.168.1.42", "port": 8765, "token": "64-hex-char-secret", "name": "Ganesh's Mac" }
   ```
3. Android scans the QR code, opens `ws://192.168.1.42:8765`, and immediately sends `auth`:
   ```json
   {
     "type": "auth",
     "timestamp": 1798276800000,
     "payload": {
       "token": "64-hex-char-secret",
       "deviceName": "OPPO F19 Pro",
       "deviceModel": "CPH2285",
       "androidVersion": "13"
     }
   }
   ```
4. Desktop verifies the token and replies `auth_ok` (or `auth_error` and closes the socket).

## Phone → Desktop Messages

| `type` | `payload` fields | Purpose |
|---|---|---|
| `device_status` | `deviceName`, `batteryLevel` (0–100), `isCharging`, `networkType`, `signalLevel` | Live battery & status card |
| `sms_list` | `messages: [{ id, address, contactName?, body, date, type: "inbox" \| "sent", read }]` | Initial/refreshed SMS inbox |
| `sms_received` | `id`, `address`, `contactName?`, `body`, `date`, `otpCode?` | Instant new SMS / OTP alert |
| `notification_posted` | `key`, `appName`, `packageName`, `title`, `text`, `time` | Live Android notification |
| `notification_removed` | `key` | Dismiss notification when cleared on phone |
| `call_state` | `state: "idle" \| "ringing" \| "offhook"`, `number`, `contactName?` | Live SIM call state alert |
| `call_log` | `calls: [{ id, number, contactName?, type: "incoming" \| "outgoing" \| "missed", date, duration }]` | Call history |
| `sms_sent_ack` | `requestId`, `success`, `error?` | Confirmation after sending SMS |
| `action_ack` | `action`, `success`, `error?` | Confirmation for call/notification actions |

## Desktop → Phone Messages

| `type` | `payload` fields | Purpose |
|---|---|---|
| `auth_ok` | `desktopName` | Pairing/auth accepted |
| `auth_error` | `reason` | Token invalid |
| `request_sync` | `{}` | Ask phone to send fresh SMS, call log & battery |
| `send_sms` | `requestId`, `address`, `body` | Send SMS from phone's SIM |
| `place_call` | `number` | Start SIM call (`TelecomManager` / `ACTION_CALL`) |
| `call_action` | `action: "answer" \| "reject" \| "hangup"` | Control active/incoming call |
| `dismiss_notification` | `key` | Dismiss notification on phone |
| `ping` | `{}` | Keep-alive heartbeat |
