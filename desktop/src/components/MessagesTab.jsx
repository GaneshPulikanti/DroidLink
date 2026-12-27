import React from 'react';
import { Check, Copy, MessageSquare, Phone, Send } from 'lucide-react';
import { formatTime } from '../utils/formatters.js';

export default function MessagesTab({
  contacts,
  newNumber,
  setNewNumber,
  matchingContacts,
  threads,
  activeAddress,
  activeThread,
  draft,
  setDraft,
  isLive,
  copiedOtp,
  onStartNewThread,
  onOpenContactThread,
  onSelectAddress,
  onPlaceCall,
  onCopy,
  onSendSms,
}) {
  return (
    <div className="content">
      <div className="messages-layout">
        <div className="thread-list">
          <form className="thread-header" onSubmit={onStartNewThread}>
            <input
              className="input"
              placeholder={contacts.length > 0 ? `Search ${contacts.length} contacts or number...` : 'New SMS number...'}
              value={newNumber}
              onChange={(e) => setNewNumber(e.target.value)}
            />
            <button className="btn btn-sm" type="submit">
              +
            </button>
          </form>
          {matchingContacts.length > 0 && (
            <div style={{ borderBottom: '1px solid var(--border)', background: 'rgba(255, 244, 232, 0.7)' }}>
              {matchingContacts.map((c) => (
                <div
                  key={`${c.name}-${c.number}`}
                  className="thread-item"
                  style={{ padding: '9px 14px', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
                  onClick={() => onOpenContactThread(c.name, c.number)}
                >
                  <div style={{ minWidth: 0 }}>
                    <div className="thread-sender">{c.name}</div>
                    <div className="thread-preview">{c.number}</div>
                  </div>
                  <button
                    className="btn btn-sm"
                    type="button"
                    title={`Call ${c.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onPlaceCall(c.number, c.name);
                    }}
                  >
                    <Phone size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}
          {threads.length === 0 ? (
            <div className="empty-state">
              <MessageSquare size={24} />
              <p style={{ fontSize: 12 }}>No SMS yet. Pair your phone or try Demo Mode.</p>
            </div>
          ) : (
            threads.map((t) => (
              <button
                key={t.address}
                className={`thread-item ${activeAddress === t.address ? 'active' : ''}`}
                onClick={() => onSelectAddress(t.address)}
              >
                <div className="thread-top">
                  <span className="thread-sender">{t.contactName}</span>
                  <span className="thread-time">{formatTime(t.latest.date)}</span>
                </div>
                <div className="thread-preview">{t.latest.body}</div>
              </button>
            ))
          )}
        </div>

        <div className="chat-pane">
          {activeThread ? (
            <>
              <div className="chat-head">
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{activeThread.contactName}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{activeThread.address}</div>
                </div>
                <button
                  className="btn btn-sm"
                  onClick={() => onPlaceCall(activeThread.address, activeThread.contactName)}
                >
                  <Phone size={13} /> Call via SIM
                </button>
              </div>
              <div className="chat-messages">
                {activeThread.items.map((m) => (
                  <div key={m.id} className={`bubble ${m.type === 'sent' ? 'sent' : ''}`}>
                    <span>{m.body}</span>
                    {m.otpCode && (
                      <button className="otp-chip" onClick={() => onCopy(m.otpCode)}>
                        {copiedOtp === m.otpCode ? <Check size={12} /> : <Copy size={12} />}
                        OTP {m.otpCode}
                      </button>
                    )}
                    <span className="bubble-meta">{formatTime(m.date)}</span>
                  </div>
                ))}
              </div>
              <form className="chat-composer" onSubmit={onSendSms}>
                <input
                  className="input"
                  placeholder="Reply via phone SIM..."
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
                <button className="btn btn-primary" type="submit" disabled={!draft.trim() || !isLive}>
                  <Send size={14} /> Send
                </button>
              </form>
            </>
          ) : (
            <div className="empty-state">
              <MessageSquare size={28} />
              <h3>SMS &amp; OTPs</h3>
              <p style={{ fontSize: 13 }}>Select a conversation or pair your Android phone to view live texts.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
