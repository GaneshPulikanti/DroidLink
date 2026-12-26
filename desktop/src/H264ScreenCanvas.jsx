import React, { useEffect, useRef, useState } from 'react';
import { MonitorSmartphone } from 'lucide-react';

const MAGIC = 0xd1;
const TYPE_CONFIG = 0x01;
const TYPE_KEYFRAME = 0x02;
const TYPE_DELTA = 0x03;
const HEADER_SIZE = 12;

/**
 * Extracts exact WebCodecs H.264 codec string (e.g. "avc1.42e01f") from an Annex-B SPS NAL unit.
 */
function extractAvcCodecFromAnnexB(data) {
  for (let i = 0; i < data.length - 6; i++) {
    let start = -1;
    if (data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 0 && data[i + 3] === 1) {
      start = i + 4;
    } else if (data[i] === 0 && data[i + 1] === 0 && data[i + 2] === 1) {
      start = i + 3;
    }
    if (start !== -1 && (data[start] & 0x1f) === 7 && start + 3 < data.length) {
      const hex = (n) => n.toString(16).padStart(2, '0');
      return `avc1.${hex(data[start + 1])}${hex(data[start + 2])}${hex(data[start + 3])}`;
    }
  }
  return null;
}

export default function H264ScreenCanvas({
  api,
  active,
  touchEnabled,
  onMeta,
  onActiveChange,
  onInput,
  onRequestKeyframe,
  onNotify,
}) {
  const canvasRef = useRef(null);
  const decoderRef = useRef(null);
  const configuredCodecRef = useRef('');
  const configuredSizeRef = useRef({ w: 0, h: 0 });
  const waitingForKeyRef = useRef(true);
  const cachedSpsRef = useRef(null);
  const dragStartRef = useRef(null);
  const [hasFrame, setHasFrame] = useState(false);
  const [ripples, setRipples] = useState([]);
  const [supported] = useState(() => typeof window !== 'undefined' && 'VideoDecoder' in window);

  const spawnRipple = (normX, normY) => {
    const id = `${Date.now()}-${Math.random()}`;
    setRipples((prev) => [...prev.slice(-4), { id, x: normX * 100, y: normY * 100 }]);
    setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 340);
  };

  useEffect(() => {
    if (!active) {
      waitingForKeyRef.current = true;
    }
  }, [active]);

  useEffect(() => {
    if (!api?.onVideoFrame || !supported) return undefined;

    let decodedFrames = 0;
    let fpsTimerStart = performance.now();
    let lastMetaPush = 0;

    const resetDecoder = () => {
      try {
        decoderRef.current?.close();
      } catch {
        // ignore
      }
      decoderRef.current = null;
      configuredCodecRef.current = '';
      waitingForKeyRef.current = true;
    };

    const ensureDecoder = (codec, width, height) => {
      const needReconfig =
        !decoderRef.current ||
        decoderRef.current.state === 'closed' ||
        configuredCodecRef.current !== codec ||
        configuredSizeRef.current.w !== width ||
        configuredSizeRef.current.h !== height;

      if (!needReconfig) return decoderRef.current;

      resetDecoder();

      const decoder = new VideoDecoder({
        output: (frame) => {
          try {
            const canvas = canvasRef.current;
            if (canvas) {
              const fw = frame.displayWidth || frame.codedWidth;
              const fh = frame.displayHeight || frame.codedHeight;
              if (canvas.width !== fw || canvas.height !== fh) {
                canvas.width = fw;
                canvas.height = fh;
              }
              const ctx = canvas.getContext('2d', { desynchronized: true, alpha: false });
              if (ctx) ctx.drawImage(frame, 0, 0, fw, fh);
              setHasFrame(true);
            }
          } finally {
            frame.close();
          }

          decodedFrames += 1;
          const now = performance.now();
          if (now - fpsTimerStart >= 900) {
            const measuredFps = Math.round((decodedFrames * 1000) / (now - fpsTimerStart));
            decodedFrames = 0;
            fpsTimerStart = now;
            if (now - lastMetaPush > 400) {
              lastMetaPush = now;
              onMeta?.({ width, height, fps: measuredFps });
            }
          }
        },
        error: () => {
          resetDecoder();
          onRequestKeyframe?.();
        },
      });

      decoder.configure({
        codec,
        codedWidth: width,
        codedHeight: height,
        hardwareAcceleration: 'prefer-hardware',
        optimizeForLatency: true,
      });

      decoderRef.current = decoder;
      configuredCodecRef.current = codec;
      configuredSizeRef.current = { w: width, h: height };
      return decoder;
    };

    const offVideo = api.onVideoFrame((raw) => {
      if (!raw) return;
      const bytes =
        raw instanceof Uint8Array
          ? raw
          : new Uint8Array(raw.buffer || raw, raw.byteOffset || 0, raw.byteLength || raw.length || 0);
      if (bytes.byteLength <= HEADER_SIZE) return;

      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      if (view.getUint8(0) !== MAGIC) return;

      const type = view.getUint8(1);
      const width = view.getUint16(2, false);
      const height = view.getUint16(4, false);
      const timestampMs = view.getUint32(8, false);
      const nal = bytes.subarray(HEADER_SIZE);

      onActiveChange?.(true);

      if (type === TYPE_CONFIG) {
        cachedSpsRef.current = nal;
        const codec = extractAvcCodecFromAnnexB(nal) || 'avc1.42e01f';
        try {
          ensureDecoder(codec, width, height);
        } catch {
          // Wait for next keyframe
        }
        return;
      }

      const isKey = type === TYPE_KEYFRAME;
      if (!isKey && waitingForKeyRef.current) {
        return;
      }

      let codec = configuredCodecRef.current;
      if (isKey) {
        const parsed = extractAvcCodecFromAnnexB(nal);
        if (parsed) codec = parsed;
        if (!codec && cachedSpsRef.current) {
          codec = extractAvcCodecFromAnnexB(cachedSpsRef.current);
        }
        if (!codec) codec = 'avc1.42e01f';
      }

      if (!codec) return;

      try {
        const decoder = ensureDecoder(codec, width, height);
        if (decoder.state !== 'configured') return;

        // Avoid building decode queue latency
        if (!isKey && decoder.decodeQueueSize > 3) {
          waitingForKeyRef.current = true;
          onRequestKeyframe?.();
          return;
        }

        const chunk = new EncodedVideoChunk({
          type: isKey ? 'key' : 'delta',
          timestamp: timestampMs * 1000,
          data: nal,
        });
        decoder.decode(chunk);
        if (isKey) {
          waitingForKeyRef.current = false;
          onMeta?.((prev) => ({ width, height, fps: prev?.fps || 0 }));
        }
      } catch {
        resetDecoder();
        onRequestKeyframe?.();
      }
    });

    return () => {
      offVideo();
      resetDecoder();
    };
  }, [api, supported]);

  const getNormalizedPoint = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e) => {
    e.preventDefault();
    if (!active || !touchEnabled) {
      if (active && !touchEnabled) {
        onNotify?.('Enable "Remote Touch Control" in DroidLink SETUP on your phone');
      }
      return;
    }
    const pt = getNormalizedPoint(e);
    if (!pt) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    spawnRipple(pt.x, pt.y);
    dragStartRef.current = { ...pt, t: Date.now() };
  };

  const handlePointerUp = (e) => {
    e.preventDefault();
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (!start || !active || !touchEnabled) return;
    const end = getNormalizedPoint(e);
    if (!end) return;
    const dist = Math.hypot(end.x - start.x, end.y - start.y);
    if (dist < 0.025) {
      onInput?.({ action: 'tap', x: end.x, y: end.y });
    } else {
      const durationMs = Math.max(110, Math.min(900, Date.now() - start.t));
      onInput?.({
        action: 'swipe',
        x1: start.x,
        y1: start.y,
        x2: end.x,
        y2: end.y,
        durationMs,
      });
    }
  };

  return (
    <div className="mirror-stage">
      {!supported ? (
        <div className="mirror-empty">
          <div style={{ fontWeight: 600, fontSize: 14 }}>WebCodecs Unavailable</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 240 }}>
            Please update Electron or use the optional scrcpy fallback below.
          </div>
        </div>
      ) : (
        <div className="mirror-canvas-wrap" style={{ display: hasFrame ? 'inline-block' : 'none' }}>
          <canvas
            ref={canvasRef}
            className={`mirror-image ${touchEnabled ? 'mirror-interactive' : ''}`}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            onPointerCancel={() => {
              dragStartRef.current = null;
            }}
          />
          {ripples.map((r) => (
            <span
              key={r.id}
              className="tap-ripple"
              style={{ left: `${r.x}%`, top: `${r.y}%` }}
            />
          ))}
        </div>
      )}

      {supported && !hasFrame && (
        <div className="mirror-empty">
          <MonitorSmartphone size={36} style={{ opacity: 0.45 }} />
          <div style={{ fontWeight: 600, fontSize: 14 }}>HD Hardware H.264 — No Developer Options</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', maxWidth: 250 }}>
            Click <strong>Start Mirror</strong> below (or tap <strong>Share Screen to Mac</strong> on your phone).
          </div>
        </div>
      )}
    </div>
  );
}
