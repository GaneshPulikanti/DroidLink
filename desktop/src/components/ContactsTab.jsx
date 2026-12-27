import React from 'react';
import { Check, Copy, MessageSquare, Phone, RefreshCw, Users, X } from 'lucide-react';

export function ContactDetailsModal({
  contact,
  messages,
  calls,
  copiedOtp,
  onCopy,
  onClose,
  onCall,
  onMessage,
}) {
  if (!contact) return null;
  const digits = (contact.number || '').replace(/\D/g, '');
  const matchKey = digits.length > 10 ? digits.slice(-10) : digits;
  const smsCount = messages.filter((m) => {
    const md = (m.address || '').replace(/\D/g, '');
    return matchKey && md.endsWith(matchKey);
  }).length;
  const callCount = calls.filter((c) => {
    const cd = (c.number || '').replace(/\D/g, '');
    return matchKey && cd.endsWith(matchKey);
  }).length;
  const initial = (contact.name || '#').trim().charAt(0).toUpperCase();

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ width: 'min(400px, 92vw)' }} onClick={(e) => e.stopPropagation()}>
        <div className="device-row" style={{ alignItems: 'flex-start', gap: 12 }}>
          <div className="row-sm" style={{ gap: 12, alignItems: 'center' }}>
            <span className="contact-avatar" style={{ width: 48, height: 48, fontSize: 19 }}>
              {initial}
            </span>
            <div>
              <h3 style={{ fontSize: 16, lineHeight: 1.3 }}>{contact.name}</h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                {callCount} call{callCount === 1 ? '' : 's'} · {smsCount} message{smsCount === 1 ? '' : 's'}
              </div>
            </div>
          </div>
          <button className="btn btn-sm" onClick={onClose} title="Close">
            <X size={14} />
          </button>
        </div>

        <div className="kv-row" style={{ padding: '10px 12px', borderRadius: 12, background: 'rgba(246, 239, 233, 0.72)' }}>
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Phone Number</div>
            <div className="mono" style={{ fontSize: 14, fontWeight: 700, marginTop: 2 }}>
              {contact.number}
            </div>
          </div>
          <button
            className="btn btn-sm"
            onClick={() => onCopy(contact.number)}
            title="Copy phone number"
          >
            {copiedOtp === contact.number ? <Check size={13} /> : <Copy size={13} />}
            {copiedOtp === contact.number ? 'Copied' : 'Copy'}
          </button>
        </div>

        <div className="row-sm">
          <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => onCall(contact)}>
            <Phone size={14} /> Call
          </button>
          <button className="btn" style={{ flex: 1 }} onClick={() => onMessage(contact)}>
            <MessageSquare size={14} /> Message
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ContactsTab({
  contacts,
  filteredContacts,
  contactSearch,
  setContactSearch,
  connected,
  onSync,
  onSelectContact,
  onMessageContact,
  onCallContact,
}) {
  return (
    <div className="content scrollable">
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="device-row" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 style={{ fontSize: 15 }}>Contacts ({contacts.length})</h3>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              Search your phonebook to call or message anyone directly.
            </div>
          </div>
          <div className="row-sm" style={{ flexWrap: 'wrap' }}>
            <input
              className="input"
              style={{ width: 240, padding: '7px 12px', fontSize: 13 }}
              placeholder="Search name or number..."
              value={contactSearch}
              onChange={(e) => setContactSearch(e.target.value)}
            />
            <button
              className="btn btn-sm"
              disabled={!connected}
              onClick={onSync}
            >
              <RefreshCw size={13} /> Sync
            </button>
          </div>
        </div>
      </div>

      {filteredContacts.length === 0 ? (
        <div className="empty-state" style={{ height: 'auto', padding: 48 }}>
          <Users size={32} />
          <h3>{contacts.length === 0 ? 'No Contacts Synced Yet' : 'No Matching Contacts'}</h3>
          <p style={{ fontSize: 13 }}>
            {contacts.length === 0
              ? 'Allow Contacts permission on your phone and click Sync.'
              : 'Try a different name or phone number.'}
          </p>
        </div>
      ) : (
        <div className="contacts-grid">
          {filteredContacts.slice(0, 200).map((c) => {
            const initial = (c.name || '#').trim().charAt(0).toUpperCase();
            return (
              <div
                key={`${c.name}-${c.number}`}
                className="contact-card"
                style={{ cursor: 'pointer' }}
                onClick={() => onSelectContact(c)}
              >
                <div className="row-sm" style={{ minWidth: 0, flex: 1 }}>
                  <span className="contact-avatar">{initial}</span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="contact-name-full">
                      {c.name}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', wordBreak: 'break-all' }}>
                      {c.number}
                    </div>
                  </div>
                </div>
                <div className="row-sm" style={{ gap: 6, flexShrink: 0 }}>
                  <button
                    className="contact-icon-btn"
                    title={`Message ${c.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onMessageContact(c);
                    }}
                  >
                    <MessageSquare size={15} />
                  </button>
                  <button
                    className="contact-icon-btn primary"
                    title={`Call ${c.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onCallContact(c);
                    }}
                  >
                    <Phone size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {filteredContacts.length > 200 && (
        <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-muted)', marginTop: 14 }}>
          Showing first 200 of {filteredContacts.length} contacts — type in Search to filter.
        </div>
      )}
    </div>
  );
}
