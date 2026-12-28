import React from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  MessageSquare,
  MonitorSmartphone,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  RefreshCw,
} from 'lucide-react';
import MusicPlayerCard from '../MusicPlayerCard.jsx';
import { formatAppName, formatTime } from '../utils/formatters.js';

export default function DashboardTab({
  deviceStatus,
  isLive,
  connected,
  phoneRinging,
  mediaState,
  threads,
  calls,
  notifications,
  expandedNotifs,
  copiedOtp,
  onSync,
  onToggleFindPhone,
  onSetTab,
  onSelectThread,
  onCopy,
  onPlaceCall,
  onToggleExpandNotif,
  onMediaControl,
  onSilentSync,
}) {
  return (
    <div className="content scrollable">
      <div className="dash-hero card">
        <div className="row-sm" style={{ gap: 14 }}>
          <div className="dash-hero-icon">
            <img src="./droidlink-logo.png" alt="DroidLink" className="brand-logo-img" />
          </div>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700 }}>{deviceStatus.deviceName}</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {isLive
                ? `${deviceStatus.batteryLevel}% ${deviceStatus.isCharging ? '· Charging' : '· Battery'} · ${deviceStatus.networkType || 'Online'}`
                : 'Pair your Android phone to view live SMS, calls, emails & music'}
            </div>
          </div>
        </div>
        <div className="row-sm" style={{ flexWrap: 'wrap' }}>
          <button
            className="btn btn-sm"
            onClick={onSync}
            disabled={!connected}
          >
            <RefreshCw size={13} /> Sync
          </button>
          <button
            className={`btn btn-sm ${phoneRinging ? 'btn-danger' : ''}`}
            onClick={onToggleFindPhone}
            disabled={!connected}
          >
            <Bell size={13} /> {phoneRinging ? 'Stop Ring' : 'Find Phone'}
          </button>
          <button className="btn btn-sm" onClick={() => onSetTab('screen')}>
            <MonitorSmartphone size={13} /> Screen Control
          </button>
        </div>
      </div>

      {mediaState.active && (
        <MusicPlayerCard
          media={mediaState}
          deviceName={deviceStatus.deviceName}
          onControl={onMediaControl}
          onCopyInfo={(text) => text && onCopy(text)}
          onSync={onSilentSync}
          style={{ marginTop: 16 }}
        />
      )}

      <div className="dash-grid" style={{ marginTop: 14 }}>
        <div className="card stack-sm">
          <div className="device-row">
            <h3 style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
              <MessageSquare size={14} /> Recent Messages
            </h3>
            <button className="btn btn-sm" onClick={() => onSetTab('messages')}>View all</button>
          </div>
          {threads.length === 0 ? (
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>No messages synced yet.</p>
          ) : (
            threads.slice(0, 4).map((t) => (
              <div
                key={t.address}
                className="dash-item"
                onClick={() => {
                  onSelectThread(t.address);
                  onSetTab('messages');
                }}
              >
                <div className="device-row">
                  <span style={{ fontWeight: 600, fontSize: 13 }}>{t.contactName}</span>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{formatTime(t.latest.date)}</span>
                </div>
                <div className="dash-preview">{t.latest.body}</div>
                {t.latest.otpCode && (
                  <button
                    className="otp-chip"
                    style={{ marginTop: 4 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onCopy(t.latest.otpCode);
                    }}
                  >
                    {copiedOtp === t.latest.otpCode ? <Check size={11} /> : <Copy size={11} />}
                    OTP {t.latest.otpCode}
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        <div className="card stack-sm">
          <div className="device-row">
            <h3 style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Phone size={14} /> Recent Calls
            </h3>
            <button className="btn btn-sm" onClick={() => onSetTab('calls')}>View all</button>
          </div>
          {calls.length === 0 ? (
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>No recent calls synced yet.</p>
          ) : (
            calls.slice(0, 4).map((c) => {
              const Icon =
                c.type === 'missed'
                  ? PhoneMissed
                  : c.type === 'outgoing'
                    ? PhoneOutgoing
                    : PhoneIncoming;
              return (
                <div key={c.id} className="dash-item device-row">
                  <div className="row-sm" style={{ minWidth: 0 }}>
                    <Icon size={14} color={c.type === 'missed' ? '#f87171' : '#8ab4ff'} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 13 }} className="dash-preview">
                        {c.contactName || c.number}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {c.type} · {formatTime(c.date)}
                      </div>
                    </div>
                  </div>
                  <button
                    className="btn btn-sm btn-primary"
                    onClick={() => onPlaceCall(c.number, c.contactName || '')}
                  >
                    <Phone size={11} /> Call
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="card stack-sm">
          <div className="device-row">
            <h3 style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Bell size={14} /> Recent Notifications
            </h3>
            <button className="btn btn-sm" onClick={() => onSetTab('notifications')}>View all</button>
          </div>
          {notifications.length === 0 ? (
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>No active notifications.</p>
          ) : (
            notifications.slice(0, 4).map((n) => {
              const full = n.fullText || n.text || '';
              const canExpand = Boolean(n.expandable || full.length > 95 || full.includes('\n'));
              const isOpen = Boolean(expandedNotifs[n.key]);
              return (
                <div key={n.key} className="dash-item">
                  <div className="device-row" style={{ gap: 8, minWidth: 0 }}>
                    <span className="notif-app" style={{ margin: 0, flex: 1 }} title={n.appName || n.packageName}>
                      {formatAppName(n.appName, n.packageName)} · {formatTime(n.time)}
                    </span>
                    {canExpand && (
                      <button
                        className="icon-toggle-btn"
                        style={{ flexShrink: 0 }}
                        title={isOpen ? 'Collapse' : 'Expand full notification'}
                        onClick={() => onToggleExpandNotif(n.key)}
                      >
                        {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>
                    )}
                  </div>
                  <div style={{ fontWeight: 600, fontSize: 13, overflowWrap: 'anywhere' }}>{n.title}</div>
                  <div className={isOpen ? 'notif-full-text' : 'dash-preview'}>
                    {isOpen ? full : (n.text || full)}
                  </div>
                  {n.otpCode && (
                    <button
                      className="otp-chip"
                      style={{ marginTop: 4 }}
                      onClick={() => onCopy(n.otpCode)}
                    >
                      {copiedOtp === n.otpCode ? <Check size={11} /> : <Copy size={11} />}
                      OTP {n.otpCode}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
