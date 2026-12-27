import React, { useEffect } from 'react';
import { Check, ChevronLeft, ChevronRight, Download, FolderOpen, RefreshCw, X } from 'lucide-react';

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${n} B`;
}

export default function VideoLightbox({
  video,
  indexLabel,
  hasPrev = false,
  hasNext = false,
  onPrev,
  onNext,
  onSave,
  onReveal,
  onClose,
}) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
      if (e.key === 'ArrowLeft' && hasPrev) onPrev?.();
      if (e.key === 'ArrowRight' && hasNext) onNext?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onPrev, onNext, hasPrev, hasNext]);

  if (!video) return null;

  const pct = video.total > 0 ? Math.min(99, Math.round((video.transferred / video.total) * 100)) : 0;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="photo-lightbox" onClick={(e) => e.stopPropagation()}>
        <div className="device-row" style={{ width: '100%', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }} className="dash-preview">{video.name}</div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              {indexLabel ? `${indexLabel} · ` : ''}
              {video.size ? formatBytes(video.size) : 'Video'}
              {' · Full playback with audio & seeking'}
            </div>
          </div>
          <div className="row-sm" style={{ flexWrap: 'wrap' }}>
            {video.savedPath ? (
              <button className="btn btn-sm" onClick={() => onReveal?.(video.savedPath)}>
                <FolderOpen size={13} /> Show in Finder
              </button>
            ) : (
              <button
                className="btn btn-primary btn-sm"
                disabled={!video.ready}
                onClick={onSave}
              >
                {video.saved ? <Check size={13} /> : <Download size={13} />}
                {video.saved ? 'Saved!' : 'Save to Downloads'}
              </button>
            )}
            <button className="btn btn-sm" onClick={onClose}>
              <X size={14} />
            </button>
          </div>
        </div>

        <div className="photo-lightbox-stage" style={{ position: 'relative', cursor: 'default' }}>
          {hasPrev && (
            <button
              type="button"
              className="lightbox-nav-btn prev"
              onClick={onPrev}
              title="Previous video (←)"
            >
              <ChevronLeft size={22} />
            </button>
          )}
          {hasNext && (
            <button
              type="button"
              className="lightbox-nav-btn next"
              onClick={onNext}
              title="Next video (→)"
            >
              <ChevronRight size={22} />
            </button>
          )}

          {video.error ? (
            <div style={{ padding: 36, textAlign: 'center', color: '#fecaca', fontSize: 13 }}>
              Could not play video: {video.error}
            </div>
          ) : video.ready && video.url ? (
            <video
              key={video.streamId}
              src={video.url}
              controls
              autoPlay
              playsInline
              className="video-lightbox-player"
            />
          ) : (
            <div style={{ padding: 48, textAlign: 'center', color: '#f3ecfb', width: '100%', maxWidth: 360 }}>
              <RefreshCw size={26} style={{ opacity: 0.85, marginBottom: 12 }} />
              <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>
                Buffering video over Wi-Fi…
              </div>
              <div style={{ fontSize: 12, color: '#cfc3df', marginBottom: 12 }}>
                {video.total > 0
                  ? `${formatBytes(video.transferred)} / ${formatBytes(video.total)} · ${pct}%`
                  : 'Starting stream...'}
              </div>
              <div className="transfer-track" style={{ background: 'rgba(255,255,255,0.18)' }}>
                <div className="transfer-fill" style={{ width: `${Math.max(4, pct)}%` }} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
