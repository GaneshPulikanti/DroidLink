export function formatTime(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatDuration(sec) {
  if (!sec) return '0s';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m ? `${m}m ${s}s` : `${s}s`;
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${n} B`;
}

export function formatVideoDuration(ms) {
  const totalSec = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function isVideoEntry(en) {
  if (!en || en.isDir) return false;
  const mime = (en.mimeType || '').toLowerCase();
  if (mime.startsWith('video/')) return true;
  return /\.(mp4|mov|m4v|webm|mkv|3gp)$/i.test(en.name || '');
}

const APP_LABELS = {
  'com.google.android.googlequicksearchbox': 'Google',
  'com.google.android.gm': 'Gmail',
  'com.google.android.youtube': 'YouTube',
  'com.google.android.apps.messaging': 'Messages',
  'com.google.android.dialer': 'Phone',
  'com.whatsapp': 'WhatsApp',
  'com.instagram.android': 'Instagram',
  'org.telegram.messenger': 'Telegram',
  'com.spotify.music': 'Spotify',
};

export function formatAppName(appName, packageName) {
  const raw = String(appName || packageName || 'App').trim();
  const key = String(packageName || raw).trim().toLowerCase();
  if (APP_LABELS[key]) return APP_LABELS[key];
  if (raw.includes('.') && !raw.includes(' ')) {
    if (APP_LABELS[raw.toLowerCase()]) return APP_LABELS[raw.toLowerCase()];
    const last = raw.split('.').filter(Boolean).pop() || raw;
    return last.charAt(0).toUpperCase() + last.slice(1);
  }
  return raw;
}
