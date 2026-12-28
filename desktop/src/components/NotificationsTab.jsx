import React from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Send,
  Trash2,
} from 'lucide-react';
import MusicPlayerCard from '../MusicPlayerCard.jsx';
import { formatAppName, formatTime } from '../utils/formatters.js';

export default function NotificationsTab({
  mediaState,
  deviceName,
  notifications,
  expandedNotifs,
  replyDrafts,
  setReplyDrafts,
  copiedOtp,
  onMediaControl,
  onCopy,
  onSilentSync,
  onToggleExpandNotif,
  onDismissNotif,
  onReplyNotif,
}) {
  return (
    <div className="content scrollable">
      {mediaState.active && (
        <MusicPlayerCard
          media={mediaState}
          deviceName={deviceName}
          onControl={onMediaControl}
          onCopyInfo={(text) => text && onCopy(text)}
          onSync={onSilentSync}
          style={{ marginBottom: 16 }}
        />
      )}

      {notifications.length === 0 ? (
        <div className="empty-state">
          <Bell size={28} />
          <h3>No Notifications</h3>
          <p style={{ fontSize: 13 }}>Incoming WhatsApp, Gmail OTPs, and app alerts will show up here live.</p>
        </div>
      ) : (
        <div className="notif-list">
          {notifications.map((n) => {
            const full = n.fullText || n.text || '';
            const canExpand = Boolean(
              n.expandable || full.length > (n.text || '').length + 10 || full.includes('\n') || full.length > 95
            );
            const isOpen = Boolean(expandedNotifs[n.key]);
            return (
              <div key={n.key} className="notif-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="notif-app" title={n.appName || n.packageName}>
                      {formatAppName(n.appName, n.packageName)}
                      {n.subText ? ` · ${n.subText}` : ''} · {formatTime(n.time)}
                    </div>
                    <div className="notif-title">{n.title}</div>
                    <div className={isOpen ? 'notif-full-text' : 'notif-text-clamped'}>
                      {isOpen ? full : (n.text || full)}
                    </div>
                    {n.otpCode && (
                      <button
                        className="otp-chip"
                        style={{ marginTop: 8 }}
                        onClick={() => onCopy(n.otpCode)}
                      >
                        {copiedOtp === n.otpCode ? <Check size={12} /> : <Copy size={12} />}
                        OTP {n.otpCode}
                      </button>
                    )}
                  </div>
                  <div className="row-sm" style={{ gap: 6, flexShrink: 0 }}>
                    {canExpand && (
                      <button
                        className="btn btn-sm"
                        title={isOpen ? 'Collapse' : 'Show full message / email'}
                        onClick={() => onToggleExpandNotif(n.key)}
                      >
                        {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>
                    )}
                    <button className="btn btn-sm" title="Dismiss" onClick={() => onDismissNotif(n.key)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
                {n.canReply && (
                  <form className="row-sm" onSubmit={(e) => onReplyNotif(e, n)}>
                    <input
                      className="input"
                      placeholder={n.replyLabel ? `${n.replyLabel} via ${n.appName || 'app'}...` : 'Quick reply...'}
                      value={replyDrafts[n.key] || ''}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [n.key]: e.target.value }))
                      }
                    />
                    <button
                      className="btn btn-primary btn-sm"
                      type="submit"
                      disabled={!(replyDrafts[n.key] || '').trim()}
                    >
                      <Send size={12} /> Reply
                    </button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
