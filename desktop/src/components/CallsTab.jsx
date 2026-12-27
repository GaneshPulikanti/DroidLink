import React from 'react';
import {
  Delete,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
} from 'lucide-react';
import { formatDuration, formatTime } from '../utils/formatters.js';

export default function CallsTab({
  dialNumber,
  setDialNumber,
  callSearchMatches,
  isLive,
  calls,
  lookupContactLabel,
  onPlaceCall,
}) {
  return (
    <div className="content scrollable">
      <div className="calls-layout">
        <div className="card">
          <input
            className="input dialer-display"
            placeholder="Enter number or search contact"
            value={dialNumber}
            onChange={(e) => setDialNumber(e.target.value)}
          />
          {callSearchMatches.length > 0 && (
            <div className="stack-sm" style={{ marginBottom: 10 }}>
              {callSearchMatches.map((c) => (
                <div
                  key={`dial-${c.name}-${c.number}`}
                  className="dash-item device-row"
                  style={{ padding: '7px 10px' }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div className="dash-preview" style={{ fontWeight: 600, fontSize: 12.5 }}>{c.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{c.number}</div>
                  </div>
                  <button
                    className="btn btn-sm btn-primary"
                    onClick={() => onPlaceCall(c.number, c.name)}
                  >
                    <Phone size={11} /> Call
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="dialpad">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((k) => (
              <button key={k} className="dial-key" onClick={() => setDialNumber((p) => p + k)}>
                {k}
              </button>
            ))}
          </div>
          <div className="row-sm">
            <button
              className="btn btn-primary"
              style={{ flex: 1 }}
              onClick={() => onPlaceCall()}
              disabled={!dialNumber.trim() || !isLive}
            >
              <Phone size={14} /> Dial via SIM
            </button>
            <button
              className="btn"
              onClick={() => setDialNumber((p) => p.slice(0, -1))}
              disabled={!dialNumber}
            >
              <Delete size={14} />
            </button>
          </div>
          <div className="note-box">
            Calls are dialed/answered through your phone&apos;s SIM remotely. Live call audio stays on your phone
            (or multipoint Bluetooth earbuds) due to Android/macOS OS restrictions.
          </div>
        </div>

        <div className="card" style={{ overflowY: 'auto' }}>
          <h3 style={{ fontSize: 14, marginBottom: 8 }}>Call History</h3>
          {calls.length === 0 ? (
            <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No calls synced yet.</p>
          ) : (
            calls.map((c) => {
              const Icon =
                c.type === 'missed'
                  ? PhoneMissed
                  : c.type === 'outgoing'
                    ? PhoneOutgoing
                    : PhoneIncoming;
              return (
                <div key={c.id} className="call-row">
                  <div className="row-sm">
                    <Icon
                      size={15}
                      color={c.type === 'missed' ? '#ef4444' : c.type === 'outgoing' ? '#60a5fa' : '#22c55e'}
                    />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{lookupContactLabel(c.number, c.contactName)}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {c.number} · {formatTime(c.date)} · {formatDuration(c.duration)}
                      </div>
                    </div>
                  </div>
                  <button
                    className="btn btn-sm"
                    title={`Call ${c.contactName || c.number}`}
                    onClick={() => onPlaceCall(c.number, c.contactName || '')}
                  >
                    <Phone size={12} /> Call
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
