import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Download, FolderOpen, RefreshCw, X, ZoomIn, ZoomOut } from 'lucide-react';

const MIN_ZOOM = 1;
const MAX_ZOOM = 5;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export default function PhotoLightbox({
  photo,
  indexLabel,
  hasPrev = false,
  hasNext = false,
  onPrev,
  onNext,
  connected,
  transfer,
  onStreamOriginal,
  onRevealFile,
  onSave,
  onClose,
}) {
  const stageRef = useRef(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const dragRef = useRef(null);
  const pinchBaseZoomRef = useRef(1);

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);
  useEffect(() => {
    panRef.current = pan;
  }, [pan]);

  // Reset zoom/pan cleanly when switching photos
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [photo?.id]);

  // Keyboard navigation & zoom shortcuts
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
      if (e.key === 'ArrowLeft' && hasPrev) {
        e.preventDefault();
        onPrev?.();
      }
      if (e.key === 'ArrowRight' && hasNext) {
        e.preventDefault();
        onNext?.();
      }
      if (e.key === '0') {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      }
      if (e.key === '+' || e.key === '=') {
        setZoom((z) => clamp(Number((z + 0.4).toFixed(2)), MIN_ZOOM, MAX_ZOOM));
      }
      if (e.key === '-') {
        setZoom((z) => {
          const next = clamp(Number((z - 0.4).toFixed(2)), MIN_ZOOM, MAX_ZOOM);
          if (next === 1) setPan({ x: 0, y: 0 });
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onPrev, onNext, hasPrev, hasNext]);

  // Native non-passive pinch-to-zoom (trackpad ctrlKey+wheel & macOS gesture events)
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;

    const applyZoom = (nextZoomRaw) => {
      const next = clamp(nextZoomRaw, MIN_ZOOM, MAX_ZOOM);
      setZoom(next);
      if (next <= 1.01) {
        setPan({ x: 0, y: 0 });
      } else {
        const limit = (next - 1) * 260;
        setPan((prev) => ({
          x: clamp(prev.x, -limit, limit),
          y: clamp(prev.y, -limit, limit),
        }));
      }
    };

    const onWheel = (e) => {
      // Trackpad pinch on macOS Electron sets ctrlKey = true
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const factor = Math.exp(-e.deltaY * 0.01);
        applyZoom(zoomRef.current * factor);
      } else if (zoomRef.current > 1.01) {
        // Two-finger scroll pans smoothly while zoomed in
        e.preventDefault();
        const limit = (zoomRef.current - 1) * 260;
        setPan((prev) => ({
          x: clamp(prev.x - e.deltaX, -limit, limit),
          y: clamp(prev.y - e.deltaY, -limit, limit),
        }));
      }
    };

    const onGestureStart = (e) => {
      e.preventDefault();
      pinchBaseZoomRef.current = zoomRef.current;
    };
    const onGestureChange = (e) => {
      e.preventDefault();
      applyZoom(pinchBaseZoomRef.current * (e.scale || 1));
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('gesturestart', onGestureStart, { passive: false });
    el.addEventListener('gesturechange', onGestureChange, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('gesturestart', onGestureStart);
      el.removeEventListener('gesturechange', onGestureChange);
    };
  }, []);

  const handlePointerDown = (e) => {
    if (zoom <= 1.01) return;
    e.preventDefault();
    setDragging(true);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: panRef.current.x,
      originY: panRef.current.y,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handlePointerMove = (e) => {
    const d = dragRef.current;
    if (!d) return;
    const limit = (zoomRef.current - 1) * 260;
    setPan({
      x: clamp(d.originX + (e.clientX - d.startX), -limit, limit),
      y: clamp(d.originY + (e.clientY - d.startY), -limit, limit),
    });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
    setDragging(false);
  };

  const handleDoubleClick = () => {
    if (zoom > 1.1) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    } else {
      setZoom(2.5);
    }
  };

  const zoomStep = (delta) => {
    setZoom((z) => {
      const next = clamp(Number((z + delta).toFixed(2)), MIN_ZOOM, MAX_ZOOM);
      if (next <= 1.01) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  if (!photo) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="photo-lightbox" onClick={(e) => e.stopPropagation()}>
        <div className="device-row" style={{ width: '100%', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }} className="dash-preview">{photo.name}</div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              {indexLabel ? `${indexLabel} · ` : ''}
              {photo.width && photo.height ? `${photo.width}×${photo.height} · ` : ''}
              {photo.size ? `${Math.max(1, Math.round(photo.size / 1024))} KB` : 'Photo'}
              {' · Pinch or double-click to zoom'}
            </div>
          </div>
          <div className="row-sm" style={{ flexWrap: 'wrap' }}>
            <button
              className="btn btn-sm"
              onClick={() => zoomStep(-0.5)}
              disabled={zoom <= MIN_ZOOM}
              title="Zoom out (-)"
            >
              <ZoomOut size={13} />
            </button>
            <button
              className="btn btn-sm mono"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              title="Reset zoom (0)"
              style={{ minWidth: 52 }}
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              className="btn btn-sm"
              onClick={() => zoomStep(0.5)}
              disabled={zoom >= MAX_ZOOM}
              title="Zoom in (+)"
            >
              <ZoomIn size={13} />
            </button>
            <button
              className="btn btn-primary btn-sm"
              disabled={!connected}
              onClick={onStreamOriginal}
              title="Stream full untouched original file straight to ~/Downloads/DroidLink"
            >
              {transfer && !transfer.done ? (
                <>
                  <RefreshCw size={13} />{' '}
                  {transfer.total > 0
                    ? `Saving ${Math.round((transfer.transferred / transfer.total) * 100)}%`
                    : 'Saving...'}
                </>
              ) : transfer?.done && !transfer.error ? (
                <>
                  <Check size={13} /> Saved Original
                </>
              ) : (
                <>
                  <Download size={13} /> Save Full Original
                </>
              )}
            </button>
            {transfer?.done && !transfer.error && (
              <button
                className="btn btn-sm"
                onClick={() => onRevealFile?.(transfer.savedPath)}
                title="Highlight the saved file in Finder"
              >
                <FolderOpen size={13} /> Show in Finder
              </button>
            )}
            <button
              className="btn btn-sm"
              disabled={!photo.data}
              onClick={onSave}
              title="Save fast HD preview JPEG"
            >
              {photo.loading ? 'Loading HD...' : 'Save Preview'}
            </button>
            <button className="btn btn-sm" onClick={onClose}>
              <X size={14} />
            </button>
          </div>
        </div>

        <div
          ref={stageRef}
          className={`photo-lightbox-stage ${zoom > 1.01 ? (dragging ? 'zoomed-grabbing' : 'zoomed') : ''}`}
          style={{ position: 'relative' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onDoubleClick={handleDoubleClick}
        >
          {photo.loading && (
            <div
              style={{
                position: 'absolute',
                top: 12,
                right: 12,
                zIndex: 5,
                background: 'rgba(23, 18, 30, 0.8)',
                color: '#fff',
                borderRadius: 999,
                padding: '5px 11px',
                fontSize: 11.5,
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                backdropFilter: 'blur(6px)',
              }}
            >
              <RefreshCw size={12} /> Loading HD preview...
            </div>
          )}
          {hasPrev && (
            <button
              type="button"
              className="lightbox-nav-btn prev"
              onClick={(e) => {
                e.stopPropagation();
                onPrev?.();
              }}
              title="Previous photo (←)"
            >
              <ChevronLeft size={22} />
            </button>
          )}
          {hasNext && (
            <button
              type="button"
              className="lightbox-nav-btn next"
              onClick={(e) => {
                e.stopPropagation();
                onNext?.();
              }}
              title="Next photo (→)"
            >
              <ChevronRight size={22} />
            </button>
          )}
          <img
            src={
              photo.data
                ? `data:${photo.mimeType || 'image/jpeg'};base64,${photo.data}`
                : `data:image/jpeg;base64,${photo.thumb}`
            }
            alt={photo.name}
            draggable={false}
            className="photo-lightbox-img"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transition: dragging ? 'none' : 'transform 0.08s ease-out',
            }}
          />
        </div>
      </div>
    </div>
  );
}
