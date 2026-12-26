import React, { useEffect, useState } from 'react';
import {
  Copy,
  Minus,
  Music,
  Pause,
  Play,
  Plus,
  Rewind,
  FastForward,
  Check,
} from 'lucide-react';

function formatDuration(ms) {
  if (!ms || ms < 0 || Number.isNaN(ms)) return '0:00';
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Layered minimalist Now Playing widget matching the user's attached reference:
 *   [ slim left icon rail ] [ oversized static square cover ] [ clean scrubber + transport card ]
 * Themed in DroidLink's warm cream, espresso plum & fox-orange palette.
 */
export default function MusicPlayerCard({
  media,
  deviceName = 'Phone',
  onControl,
  onCopyInfo,
  style,
}) {
  const [livePosMs, setLivePosMs] = useState(media.positionMs || 0);
  const [copied, setCopied] = useState(false);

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
  const remainingMs = duration > 0 ? Math.max(0, duration - livePosMs) : 0;
  const coverSrc = media.coverArt ? `data:image/jpeg;base64,${media.coverArt}` : null;
  const secondaryLine =
    [media.artist, media.album].filter(Boolean).join(' · ') ||
    [media.appName, deviceName].filter(Boolean).join(' · ');

  const handleSeek = (e) => {
    if (!duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetMs = Math.round(ratio * duration);
    setLivePosMs(targetMs);
    onControl?.('seek', targetMs);
  };

  const handleCopy = () => {
    const label = [media.title, media.artist].filter(Boolean).join(' — ');
    if (!label) return;
    onCopyInfo?.(label);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="lp-wrap" style={style}>
      {/* Slim Left Action Rail */}
      <div className="lp-rail">
        <button
          className="lp-rail-btn"
          title="Copy song info"
          onClick={handleCopy}
        >
          {copied ? <Check size={16} /> : <Music size={16} />}
        </button>
        <button
          className="lp-rail-btn"
          title="Volume up"
          onClick={() => onControl?.('vol_up')}
        >
          <Plus size={17} />
        </button>
        <button
          className="lp-rail-btn"
          title="Volume down"
          onClick={() => onControl?.('vol_down')}
        >
          <Minus size={17} />
        </button>
      </div>

      {/* Oversized Static Square Album Cover */}
      <div className="lp-cover">
        {coverSrc ? (
          <img
            src={coverSrc}
            alt={media.title || 'Album cover'}
            className="lp-cover-img"
          />
        ) : (
          <div className="lp-cover-fallback">
            <Music size={38} />
          </div>
        )}
      </div>

      {/* Right Clean Horizontal Control Panel */}
      <div className="lp-panel">
        <div className="lp-header">
          <div className="lp-title" title={media.title}>
            {media.title || 'Playing media'}
          </div>
          <div className="lp-sub" title={secondaryLine}>
            {secondaryLine}
          </div>
        </div>

        <div className="lp-progress">
          <div
            className="lp-bar"
            onClick={handleSeek}
            title={duration > 0 ? 'Click to seek' : undefined}
          >
            <div className="lp-bar-fill" style={{ width: `${pct}%` }} />
          </div>
          <div className="lp-times">
            <span>{formatDuration(livePosMs)}</span>
            <span>{duration > 0 ? formatDuration(remainingMs) : '0:00'}</span>
          </div>
        </div>

        <div className="lp-controls">
          <button
            className="lp-skip-btn"
            title="Previous track"
            onClick={() => onControl?.('prev')}
          >
            <Rewind size={17} fill="currentColor" />
          </button>
          <button
            className="lp-play-btn"
            title={media.isPlaying ? 'Pause' : 'Play'}
            onClick={() => onControl?.('play_pause')}
          >
            {media.isPlaying ? (
              <Pause size={18} fill="currentColor" />
            ) : (
              <Play size={18} fill="currentColor" style={{ marginLeft: 2 }} />
            )}
          </button>
          <button
            className="lp-skip-btn"
            title="Next track"
            onClick={() => onControl?.('next')}
          >
            <FastForward size={17} fill="currentColor" />
          </button>
        </div>
      </div>
    </div>
  );
}
