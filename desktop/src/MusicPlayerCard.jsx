import React, { useEffect, useState } from 'react';
import {
  Copy,
  MoreHorizontal,
  MoreVertical,
  Music,
  Pause,
  Play,
  RefreshCw,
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
 * Asymmetric capsule music player inspired by the attached design,
 * styled seamlessly in DroidLink's pastel cream, espresso plum & fox-orange palette.
 */
export default function MusicPlayerCard({
  media,
  deviceName = 'PHONE',
  onControl,
  onCopyInfo,
  onSync,
  style,
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [livePosMs, setLivePosMs] = useState(media.positionMs || 0);

  useEffect(() => {
    setLivePosMs(media.positionMs || 0);
  }, [media.positionMs, media.updatedAt, media.title]);

  // Smoothly advance the progress bar every second while actively playing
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
  const sourceLabel = [deviceName, media.appName].filter(Boolean).join(' · ').toUpperCase();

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
    <div className={`mp-shell ${drawerOpen ? 'drawer-open' : ''}`} style={style}>
      {/* Slide-out Fox-Orange Quick Action Drawer */}
      <div className="mp-drawer" aria-hidden={!drawerOpen}>
        <button
          className="mp-drawer-btn"
          title="Volume up"
          onClick={() => onControl?.('vol_up')}
        >
          <Volume2 size={17} />
        </button>
        <button
          className="mp-drawer-btn"
          title="Volume down"
          onClick={() => onControl?.('vol_down')}
        >
          <Volume1 size={17} />
        </button>
        <button
          className="mp-drawer-btn"
          title="Copy song info"
          onClick={() =>
            onCopyInfo?.([media.title, media.artist].filter(Boolean).join(' — '))
          }
        >
          <Copy size={16} />
        </button>
        <button
          className="mp-drawer-btn"
          title="Refresh track info"
          onClick={() => onSync?.()}
        >
          <RefreshCw size={16} />
        </button>
      </div>

      {/* Main Asymmetric Capsule Card */}
      <div className="mp-card">
        {/* Left Vertical Menu Toggle */}
        <button
          className="mp-menu-toggle"
          title={drawerOpen ? 'Close quick actions' : 'Open quick actions'}
          onClick={() => setDrawerOpen((v) => !v)}
        >
          {drawerOpen ? <MoreHorizontal size={19} /> : <MoreVertical size={19} />}
        </button>

        {/* Track Info + Scrubber + Controls */}
        <div className="mp-body">
          <div className="mp-source">{sourceLabel || 'PHONE AUDIO'}</div>
          <div className="mp-title" title={media.title}>
            {media.title || 'Playing media'}
          </div>
          {media.artist && (
            <div className="mp-artist" title={media.artist}>
              {media.artist}
            </div>
          )}
          <div className="mp-album">
            {media.album ? media.album : media.isPlaying ? 'Playing from your phone' : 'Paused'}
          </div>

          {/* Progress Bar Scrubber */}
          <div className="mp-progress-wrap">
            <div
              className="mp-progress-track"
              onClick={handleSeek}
              title={duration > 0 ? 'Click to seek' : undefined}
            >
              <div className="mp-progress-fill" style={{ width: `${pct}%` }} />
              {duration > 0 && (
                <span className="mp-progress-thumb" style={{ left: `${pct}%` }} />
              )}
            </div>
            <div className="mp-times">
              <span>{formatDuration(livePosMs)}</span>
              <span>{duration > 0 ? formatDuration(duration) : '--:--'}</span>
            </div>
          </div>

          {/* Outlined Circular Fox-Orange Controls */}
          <div className="mp-controls">
            <button
              className="mp-icon-ghost"
              title="Volume down"
              onClick={() => onControl?.('vol_down')}
            >
              <Volume1 size={17} />
            </button>
            <button
              className="mp-circle-btn"
              title="Previous track"
              onClick={() => onControl?.('prev')}
            >
              <SkipBack size={16} />
            </button>
            <button
              className="mp-circle-btn mp-play-btn"
              title={media.isPlaying ? 'Pause' : 'Play'}
              onClick={() => onControl?.('play_pause')}
            >
              {media.isPlaying ? <Pause size={21} /> : <Play size={21} style={{ marginLeft: 2 }} />}
            </button>
            <button
              className="mp-circle-btn"
              title="Next track"
              onClick={() => onControl?.('next')}
            >
              <SkipForward size={16} />
            </button>
            <button
              className="mp-icon-ghost"
              title="Volume up"
              onClick={() => onControl?.('vol_up')}
            >
              <Volume2 size={17} />
            </button>
          </div>
        </div>

        {/* Circular Album Cover Disc */}
        <div className="mp-disc-ring">
          <div className={`mp-disc ${media.isPlaying ? 'spinning' : ''}`}>
            {media.coverArt ? (
              <img
                src={`data:image/jpeg;base64,${media.coverArt}`}
                alt={media.title || 'Album cover'}
                className="mp-disc-img"
              />
            ) : (
              <div className="mp-disc-fallback">
                <Music size={34} />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
