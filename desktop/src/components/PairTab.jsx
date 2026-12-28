import React, { useEffect, useRef, useState } from 'react';
import { Copy, Download, RefreshCw } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

export default function PairTab({
  api,
  pairing,
  qrHost,
  qrPayload,
  selectedHost,
  setSelectedHost,
  connected,
  activeDeviceId,
  devices,
  clientInfo,
  desktopNameDraft,
  setDesktopNameDraft,
  phoneNameDraft,
  setPhoneNameDraft,
  relayUrlDraft,
  setRelayUrlDraft,
  relayStatus,
  allowRemoteFiles,
  setAllowRemoteFiles,
  keepAwake,
  setKeepAwake,
  launchAtLogin,
  setLaunchAtLogin,
  isPackaged,
  onSaveDesktopName,
  onSavePhoneName,
  onSaveRelayUrl,
  onRotateToken,
  onRotatePairCode,
  onCopy,
  onNotify,
}) {
  const qrBoxRef = useRef(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const rawCode = String(pairing?.pairCode || '').replace(/\D/g, '');
  const formattedCode = rawCode.length === 6 ? `${rawCode.slice(0, 3)} ${rawCode.slice(3)}` : '——— ———';
  const remainingSec = Math.max(0, Math.floor(((pairing?.pairCodeExpiresAt || 0) - nowMs) / 1000));
  const remMin = Math.floor(remainingSec / 60);
  const remSec = String(remainingSec % 60).padStart(2, '0');

  useEffect(() => {
    if (pairing?.pairCodeExpiresAt && remainingSec === 0 && api?.rotatePairCode) {
      onRotatePairCode?.();
    }
  }, [remainingSec, pairing?.pairCodeExpiresAt]);

  const handleSaveQrPng = () => {
    const svg = qrBoxRef.current?.querySelector('svg');
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const size = 640;
      const pad = 64;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, pad, pad, size - pad * 2, size - pad * 2);
      URL.revokeObjectURL(url);
      const a = document.createElement('a');
      a.download = 'droidlink-pairing-qr.png';
      a.href = canvas.toDataURL('image/png');
      a.click();
    };
    img.src = url;
  };

  return (
    <div className="content scrollable">
      <div className="pair-grid">
        <div className="stack-sm">
          <div className="card stack-sm" style={{ alignItems: 'center', textAlign: 'center' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
              Quick Pair Code
            </div>
            <div
              className="mono"
              style={{
                fontSize: 32,
                fontWeight: 800,
                letterSpacing: '0.16em',
                color: 'var(--text)',
                padding: '6px 14px',
                borderRadius: 14,
                background: 'rgba(255, 244, 232, 0.9)',
                border: '1px solid var(--border)',
              }}
            >
              {formattedCode}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Type on your phone to connect — works on Wi-Fi or mobile data · Refreshes in {remMin}:{remSec}
            </div>
            <div className="row-sm">
              <button
                className="btn btn-sm btn-primary"
                onClick={() => rawCode && onCopy(rawCode)}
                disabled={!rawCode}
              >
                <Copy size={12} /> Copy Code
              </button>
              <button className="btn btn-sm" onClick={onRotatePairCode}>
                <RefreshCw size={12} /> New Code
              </button>
            </div>
          </div>

          <div className="card stack-sm" style={{ alignItems: 'center' }}>
            <div className="qr-box" ref={qrBoxRef}>
              {qrPayload ? (
                <QRCodeSVG value={qrPayload} size={208} level="M" />
              ) : (
                <span style={{ color: '#111', fontSize: 12 }}>Loading QR...</span>
              )}
            </div>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
              Or scan with the <strong>DroidLink</strong> Android app, or save the QR image.
            </p>
            <div className="row-sm">
              <button className="btn btn-sm btn-primary" onClick={handleSaveQrPng} disabled={!qrPayload}>
                <Download size={12} /> Save QR PNG
              </button>
              <button className="btn btn-sm" onClick={onRotateToken}>
                <RefreshCw size={12} /> Regenerate QR
              </button>
            </div>
          </div>
        </div>

        <div className="card stack-sm">
          <h3 style={{ fontSize: 15 }}>Connection Details</h3>
          <div className="kv-row" style={{ gap: 10 }}>
            <span>Desktop Name</span>
            <form className="row-sm" style={{ flex: 1, maxWidth: 280 }} onSubmit={onSaveDesktopName}>
              <input
                className="input"
                style={{ padding: '5px 10px', fontSize: 12.5 }}
                placeholder="e.g. Ganesh's Mac"
                value={desktopNameDraft}
                onChange={(e) => setDesktopNameDraft(e.target.value)}
              />
              <button className="btn btn-sm btn-primary" type="submit">
                Save
              </button>
            </form>
          </div>
          {connected && activeDeviceId && (
            <div className="kv-row" style={{ gap: 10 }}>
              <span>Active Phone Name</span>
              <form className="row-sm" style={{ flex: 1, maxWidth: 280 }} onSubmit={onSavePhoneName}>
                <input
                  className="input"
                  style={{ padding: '5px 10px', fontSize: 12.5 }}
                  placeholder="e.g. Mom's Phone"
                  value={phoneNameDraft}
                  onChange={(e) => setPhoneNameDraft(e.target.value)}
                />
                <button className="btn btn-sm" type="submit">
                  Rename
                </button>
              </form>
            </div>
          )}
          <div className="kv-row">
            <span>Network / QR IP</span>
            <div className="row-sm" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              {(pairing?.addresses || []).map((a) => (
                <button
                  key={a.address}
                  className={`btn btn-sm ${qrHost === a.address ? 'btn-primary' : ''}`}
                  onClick={() => setSelectedHost(a.address)}
                >
                  {a.label || a.name}: {a.address}
                </button>
              ))}
            </div>
          </div>
          <div className="kv-row">
            <span>WebSocket URL</span>
            <span className="mono">
              {pairing ? `ws://${qrHost}:${pairing.port}` : '—'}
            </span>
          </div>
          <div className="kv-row">
            <span>Pairing Token</span>
            <span className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {pairing ? `${pairing.token.slice(0, 12)}…` : '—'}
              {pairing && (
                <button className="btn btn-sm" onClick={() => onCopy(pairing.token)}>
                  <Copy size={11} />
                </button>
              )}
            </span>
          </div>
          <div className="kv-row">
            <span>Phone Status</span>
            <span className={connected ? 'pill-ok' : 'pill-warn'}>
              {connected
                ? `${devices.length} connected (Active: ${clientInfo?.deviceName})`
                : 'Waiting for phone'}
            </span>
          </div>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, marginTop: 4 }} className="stack-sm">
            <div className="device-row">
              <span style={{ fontSize: 12.5, fontWeight: 700 }}>Remote Connection</span>
              <span className={relayStatus.connected ? 'pill-ok' : 'pill-muted'}>
                {relayStatus.status === 'Connected (E2EE)' ? 'Connected' : (relayStatus.status || 'Off')}
              </span>
            </div>
            <form className="row-sm" onSubmit={onSaveRelayUrl}>
              <input
                className="input"
                placeholder="Paste remote link URL (optional)"
                value={relayUrlDraft}
                onChange={(e) => setRelayUrlDraft(e.target.value)}
              />
              <button className="btn btn-sm btn-primary" type="submit">
                Save
              </button>
            </form>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.4 }}>
              Pre-configured for anywhere access (mobile data or any Wi-Fi). Clear to stay strictly Wi-Fi-only, or paste your own relay URL to self-host.
            </div>
          </div>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, marginTop: 4 }} className="stack-sm">
            <div style={{ fontSize: 12.5, fontWeight: 700 }}>Background &amp; Away Mode</div>
            <label className="row-sm" style={{ fontSize: 12.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={launchAtLogin}
                onChange={async (e) => {
                  const next = e.target.checked;
                  setLaunchAtLogin(next);
                  const res = await api?.setLaunchAtLogin?.(next);
                  if (res?.requiresPackaged) {
                    onNotify('Setting saved — auto-start activates in the installed DroidLink.app');
                  } else {
                    onNotify(next ? 'DroidLink will start silently in the Menu Bar after reboot' : 'Auto-start at login turned OFF');
                  }
                }}
              />
              <span>Auto-start in Menu Bar after Mac restart</span>
            </label>
            <label className="row-sm" style={{ fontSize: 12.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={allowRemoteFiles}
                onChange={async (e) => {
                  const next = e.target.checked;
                  setAllowRemoteFiles(next);
                  await api?.setAllowMacFiles?.(next);
                  onNotify(next ? 'Phones can browse Mac home folders' : 'Remote Mac file browsing turned OFF');
                }}
              />
              <span>Allow phone to browse Desktop, Documents &amp; Downloads</span>
            </label>
            <label className="row-sm" style={{ fontSize: 12.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={keepAwake}
                onChange={async (e) => {
                  const next = e.target.checked;
                  setKeepAwake(next);
                  await api?.setKeepAwake?.(next);
                  onNotify(next ? 'Mac will stay awake while you are away' : 'Normal Mac sleep restored');
                }}
              />
              <span>Keep Mac awake while DroidLink is running</span>
            </label>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.4 }}>
              Closing the window keeps DroidLink running quietly in the macOS Menu Bar. Use the Menu Bar icon → <strong>Quit DroidLink</strong> to exit completely.
              {!isPackaged && ' (Install DroidLink.app to enable reboot auto-start.)'}
            </div>
            <button
              className="btn btn-sm"
              onClick={() => api?.openPrivacySettings?.()}
              title="Enable Desktop / Documents access for DroidLink"
            >
              Open macOS Folder Permissions
            </button>
          </div>

          <div className="note-box">
            <strong>Oppo F19 Pro (ColorOS) Setup:</strong> After installing the companion APK, set Battery →{' '}
            <strong>Allow background activity</strong> and lock the app in Recents so ColorOS never kills the
            live connection.
          </div>
        </div>
      </div>
    </div>
  );
}
