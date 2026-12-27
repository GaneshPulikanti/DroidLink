import React from 'react';
import {
  Bell,
  Copy,
  MonitorSmartphone,
  RefreshCw,
  Volume1,
  Volume2,
} from 'lucide-react';
import H264ScreenCanvas from '../H264ScreenCanvas.jsx';

export default function ScreenControlTab({
  api,
  connected,
  screenMode,
  setScreenMode,
  mirrorActive,
  mirrorTouchEnabled,
  mirrorAudioAvailable,
  mirrorAudioEnabled,
  mirrorMeta,
  phoneRinging,
  clipText,
  setClipText,
  tools,
  turnScreenOff,
  setTurnScreenOff,
  scrcpyRunning,
  adbEndpoint,
  setAdbEndpoint,
  adbStatus,
  adbPairEndpoint,
  setAdbPairEndpoint,
  adbPairCode,
  setAdbPairCode,
  adbPairStatus,
  adbDevices,
  onMirrorMeta,
  onMirrorActiveChange,
  onScreenInput,
  onRequestKeyframe,
  onNotify,
  onToggleMirrorAudio,
  onStopNativeMirror,
  onStartNativeMirror,
  onToggleFindPhone,
  onSendClipboardToPhone,
  onLaunchScrcpy,
  onStopScrcpy,
  onAdbDiscover,
  onAdbConnect,
  onAdbPair,
}) {
  return (
    <div className="content scrollable">
      <div className="row-sm" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
        <button
          className={`btn btn-sm ${screenMode === 'native' ? 'btn-primary' : ''}`}
          onClick={() => setScreenMode('native')}
        >
          Standard
        </button>
        <button
          className={`btn btn-sm ${screenMode === 'scrcpy' ? 'btn-primary' : ''}`}
          onClick={() => setScreenMode('scrcpy')}
        >
          Screen-Off Mode
        </button>
      </div>

      {screenMode === 'native' ? (
        <div className="mirror-layout">
          <div className="card mirror-viewer-card">
            <div className="device-row" style={{ width: '100%' }}>
              <div className="row-sm">
                <h3 style={{ fontSize: 15 }}>Phone Screen</h3>
                <span className={mirrorActive ? 'pill-ok' : 'pill-muted'}>
                  {mirrorActive
                    ? `LIVE${mirrorMeta.fps ? ` · ${mirrorMeta.fps} FPS` : ''}`
                    : 'Idle'}
                </span>
              </div>
              <span className={mirrorTouchEnabled ? 'pill-ok' : 'pill-warn'}>
                {mirrorTouchEnabled ? 'Touch ON' : 'View Only'}
              </span>
            </div>

            {mirrorTouchEnabled && connected && (
              <button
                className="btn btn-sm"
                style={{ width: '100%' }}
                onClick={() => api?.sendCommand('disable_touch_control', {})}
                title="Instantly turns OFF Accessibility on your phone so banking & UPI apps open normally"
              >
                Pause Touch Control (For Banking / UPI Apps)
              </button>
            )}

            <H264ScreenCanvas
              api={api}
              active={mirrorActive}
              touchEnabled={mirrorTouchEnabled}
              audioEnabled={mirrorAudioEnabled}
              onMeta={onMirrorMeta}
              onActiveChange={onMirrorActiveChange}
              onInput={onScreenInput}
              onRequestKeyframe={onRequestKeyframe}
              onNotify={onNotify}
            />

            <div className="row-sm" style={{ width: '100%' }}>
              <button
                className={`btn btn-sm ${mirrorAudioEnabled ? 'btn-primary' : ''}`}
                style={{ flex: 1 }}
                onClick={onToggleMirrorAudio}
              >
                {mirrorAudioEnabled ? <Volume2 size={13} /> : <Volume1 size={13} />}
                {mirrorAudioEnabled ? 'App Audio: ON' : 'App Audio: Muted'}
                {mirrorActive && !mirrorAudioAvailable ? ' (grant Mic perm)' : ''}
              </button>
            </div>

            <div className="mirror-nav-bar">
              <button
                className="btn btn-sm"
                disabled={!mirrorActive || !mirrorTouchEnabled}
                onClick={() => onScreenInput({ action: 'back' })}
              >
                Back
              </button>
              <button
                className="btn btn-sm"
                disabled={!mirrorActive || !mirrorTouchEnabled}
                onClick={() => onScreenInput({ action: 'home' })}
              >
                Home
              </button>
              <button
                className="btn btn-sm"
                disabled={!mirrorActive || !mirrorTouchEnabled}
                onClick={() => onScreenInput({ action: 'recents' })}
              >
                Recents
              </button>
            </div>

            <div className="row-sm" style={{ width: '100%' }}>
              {mirrorActive ? (
                <button className="btn btn-danger" style={{ flex: 1 }} onClick={onStopNativeMirror}>
                  Stop Mirror
                </button>
              ) : (
                <button className="btn btn-primary" style={{ flex: 1 }} onClick={onStartNativeMirror}>
                  <MonitorSmartphone size={14} /> Start Screen Share
                </button>
              )}
            </div>

            {!mirrorTouchEnabled && (
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', textAlign: 'center', lineHeight: 1.45 }}>
                Want to click &amp; swipe from your Mac? Turn ON <strong>Remote Touch Control</strong> inside DroidLink&apos;s SETUP card on your phone.
              </div>
            )}
          </div>

          <div className="stack-sm">
            <div className="card stack-sm">
              <h3 style={{ fontSize: 15 }}>Quick Controls</h3>
              <p style={{ fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                Works even while your phone is locked or on the charger.
              </p>
              <div className="row-sm">
                <button
                  className={`btn ${phoneRinging ? 'btn-danger' : 'btn-primary'}`}
                  style={{ flex: 1 }}
                  onClick={onToggleFindPhone}
                  disabled={!connected}
                >
                  <Bell size={14} />
                  {phoneRinging ? 'Stop Ringing' : 'Find My Phone (Ring Loud)'}
                </button>
              </div>
              <form className="row-sm" onSubmit={onSendClipboardToPhone}>
                <input
                  className="input"
                  placeholder="Text to send to phone clipboard (or leave blank to send Mac's clipboard)"
                  value={clipText}
                  onChange={(e) => setClipText(e.target.value)}
                />
                <button className="btn btn-sm" type="submit" disabled={!connected}>
                  <Copy size={12} /> Push
                </button>
              </form>
            </div>

            <div className="card stack-sm">
              <h3 style={{ fontSize: 15 }}>Live Screen Control</h3>
              <p style={{ fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                Smooth mirror of your phone screen with touch, two-finger scroll, and live audio.
              </p>
              <div className="kv-row">
                <span>Quality</span>
                <span className="mono">HD · 30 FPS</span>
              </div>
              <div className="kv-row">
                <span>Resolution</span>
                <span className="mono">
                  {mirrorMeta.width && mirrorMeta.height ? `${mirrorMeta.width}×${mirrorMeta.height}` : 'Auto'}
                </span>
              </div>
              <div className="kv-row">
                <span>Internet Needed</span>
                <span className="pill-ok">No (Same Wi-Fi)</span>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="screen-grid">
          <div className="card stack-sm">
            <h3 style={{ fontSize: 15 }}>Pro Screen-Off Mode (scrcpy -S)</h3>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Powers OFF your phone&apos;s physical OLED panel while giving you 60 FPS control, keyboard typing, and passcode unlock from your Mac.
            </p>
            <div className="kv-row">
              <span>adb</span>
              <span className={tools.adb ? 'pill-ok' : 'pill-warn'}>
                {tools.adb ? 'Installed' : 'Missing'}
              </span>
            </div>
            <div className="kv-row">
              <span>scrcpy</span>
              <span className={tools.scrcpy ? 'pill-ok' : 'pill-warn'}>
                {tools.scrcpy ? 'Installed' : 'Not installed'}
              </span>
            </div>
            {!tools.scrcpy && (
              <div className="code-line">brew install scrcpy</div>
            )}
            <label className="row-sm" style={{ fontSize: 13, cursor: 'pointer', marginTop: 4 }}>
              <input
                type="checkbox"
                checked={turnScreenOff}
                onChange={(e) => setTurnScreenOff(e.target.checked)}
              />
              <span>Turn phone screen OFF while mirroring (<code>-S</code>)</span>
            </label>
            <div className="row-sm" style={{ marginTop: 6 }}>
              <button className="btn btn-primary" style={{ flex: 1 }} onClick={onLaunchScrcpy}>
                <MonitorSmartphone size={14} />
                {scrcpyRunning ? 'scrcpy Running' : 'Launch Phone Screen'}
              </button>
              {scrcpyRunning && (
                <button className="btn btn-danger" onClick={onStopScrcpy}>
                  Stop
                </button>
              )}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
              Shortcuts: <strong>Left Cmd + O</strong> (screen off) · <strong>Left Cmd + Shift + O</strong> (screen on)
            </div>
          </div>

          <div className="card stack-sm">
            <div className="device-row">
              <h3 style={{ fontSize: 15 }}>Wireless Debugging</h3>
              <button className="btn btn-sm" onClick={onAdbDiscover}>
                <RefreshCw size={12} /> Auto-Find Phone
              </button>
            </div>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
              On Android: <strong>Developer Options → Wireless Debugging</strong>. Click <strong>Auto-Find</strong> to fill the IP &amp; port automatically.
            </p>
            <form className="row-sm" onSubmit={onAdbConnect}>
              <input
                className="input"
                placeholder="Connect IP:PORT (e.g. 192.168.1.3:44855)"
                value={adbEndpoint}
                onChange={(e) => setAdbEndpoint(e.target.value)}
              />
              <button className="btn" type="submit">Connect</button>
            </form>
            {adbStatus && (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{adbStatus}</div>
            )}

            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, marginTop: 4 }} className="stack-sm">
              <div style={{ fontSize: 12, fontWeight: 600 }}>First-Time Pairing (6-digit code)</div>
              <form className="stack-sm" onSubmit={onAdbPair}>
                <input
                  className="input"
                  style={{ width: '100%', minWidth: 0 }}
                  placeholder="Pairing IP:PORT"
                  value={adbPairEndpoint}
                  onChange={(e) => setAdbPairEndpoint(e.target.value)}
                />
                <div className="row-sm" style={{ width: '100%' }}>
                  <input
                    className="input"
                    style={{ flex: 1, minWidth: 0 }}
                    placeholder="6-digit code"
                    value={adbPairCode}
                    onChange={(e) => setAdbPairCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  />
                  <button className="btn btn-primary" style={{ flexShrink: 0 }} type="submit">Pair</button>
                </div>
              </form>
              {adbPairStatus && (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{adbPairStatus}</div>
              )}
            </div>

            {adbDevices.filter((d) => d.state === 'device').length > 0 && (
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                {adbDevices
                  .filter((d) => d.state === 'device')
                  .slice(0, 2)
                  .map((d) => (
                    <div key={d.serial} className="mono">
                      ● {d.model} — {d.serial}
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
