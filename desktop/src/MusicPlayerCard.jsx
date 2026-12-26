import React, { useEffect, useState } from 'react';
import {
  Copy,
  Music,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
} from 'lucide-react';

function formatDuration(ms) {
  if (!ms || ms < 0 || Number.isNaN(ms)) return '0:00';
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Modern Apple Music / macOS frosted-glass Now Playing card
 * with static album art, soft ambient cover-art glow, interactive
 * scrubber bar, and sleek DroidLink pastel-fox palette.
 */
export default function MusicPlayerCard({
  media,
  deviceName = 'Phone',
  onControl,
  onCopyInfo,
  style,
}) {
  const [livePosMs, setLivePosMs] = useState(media.positionMs || 0);

  useEffect(() => {
    setLivePosMs(media.positionMs || 0);
  }, [media.positionMs, media.updatedAt, media.title]);

  useEffect(() => {
    if (!media.isPlaying || !media.durationMs) return undefined;
    const basePos = media.positionMs || 0;
    const baseAt = media.updatedAt || Date.now();
    const tick = () => {
      const elapsed = Math.max(0, Date.now() - baseAt);
      setLivePosMs(Math.min(media.durationMs, basePos + elapsed));
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [media.isPlaying, media.durationMs, media.positionMs, media.updatedAt]);

  const duration = media.durationMs || 0;
  const pct = duration > 0 ? Math.max(0, Math.min(100, (livePosMs / duration) * 100)) : 0;
  const coverSrc = media.coverArt ? `data:image/jpeg;base64,${media.coverArt}` : null;
  const subtitle = [media.artist, media.album].filter(Boolean).join(' · ') || 'Phone Audio';

  const handleSeek = (e) => {
    if (!duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetMs = Math.round(ratio * duration);
    setLivePosMs(targetMs);
    onControl?.('seek', targetMs);
  };

  return (
    <div className="np-card" style={style}>
      {/* Soft blurred ambient glow derived from the real album cover */}
      {coverSrc && (
        <img
          src={coverSrc}
          alt=""
          aria-hidden="true"
          className="np-ambient-bg"
        />
      )}
      <div className="np-glass-wash" aria-hidden="true" />

      <div className="np-inner">
        {/* Static Rounded-Square Album Cover */}
        <div className="np-art-wrap">
          {coverSrc ? (
            <img
              src={coverSrc}
              alt={media.title || 'Album cover'}
              className="np-art-img"
            />
          ) : (
            <div className="np-art-fallback">
              <Music size={30} />
            </div>
          )}
          <div className={`np-eq-pill ${media.isPlaying ? 'playing' : ''}`} aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        </div>

        {/* Track Meta + Hairline Scrubber */}
        <div className="np-info">
          <div className="np-meta-top">
            <span className="np-source-chip">
              {media.appName || 'Audio'} · {deviceName}
            </span>
            <button
              className="np-copy-btn"
              title="Copy song info"
              onClick={() =>
                onCopyInfo?.([media.title, media.artist].filter(Boolean).join(' — '))
              }
            >
              <Copy size={12} />
            </button>
          </div>

          <div className="np-title" title={media.title}>
            {media.title || 'Playing media'}
          </div>
          <div className="np-subtitle" title={subtitle}>
            {subtitle}
          </div>

          <div className="np-scrubber-row">
            <span className="np-time">{formatDuration(livePosMs)}</span>
            <div
              className="np-track"
              onClick={handleSeek}
              title={duration > 0 ? 'Click to seek' : undefined}
            >
              <div className="np-track-fill" style={{ width: `${pct}%` }} />
              {duration > 0 && (
                <span className="np-track-thumb" style={{ left: `${pct}%` }} />
              )}
            </div>
            <span className="np-time">{duration > 0 ? formatDuration(duration) : '--:--'}</span>
          </div>
        </div>

        {/* Transport & Volume Cluster */}
        <div className="np-controls">
          <div className="np-transport">
            <button
              className="np-ghost-btn"
              title="Previous"
              onClick={() => onControl?.('prev')}
            >
              <SkipBack size={18} />
            </button>
            <button
              className="np-play-btn"
              title={media.isPlaying ? 'Pause' : 'Play'}
              onClick={() => onControl?.('play_pause')}
            >
              {media.isPlaying ? (
                <Pause size={20} fill="currentColor" />
              ) : (
                <Play size={20} fill="currentColor" style={{ marginLeft: 2 }} />
              )}
            </button>
            <button
              className="np-ghost-btn"
              title="Next"
              onClick={() => onControl?.('next')}
            >
              <SkipForward size={18} />
            </button>
          </div>

          <div className="np-vol-row">
            <button
              className="np-vol-btn"
              title="Volume down"
              onClick={() => onControl?.('vol_down')}
            >
              <Volume1 size={14} />
            </button>
            <button
              className="np-vol-btn"
              title="Volume up"
              onClick={() => onControl?.('vol_up')}
            >
              <Volume2 size={14} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
