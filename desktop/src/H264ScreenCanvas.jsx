import React, { useEffect, useRef, useState } from 'react';
import { MonitorSmartphone } from 'lucide-react';

const MAGIC = 0xd1;
const AUDIO_MAGIC = 0xd2;
const AUDIO_HEADER_SIZE = 8;
const TYPE_CONFIG = 0x01;
const TYPE_KEYFRAME = 0x02;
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

/**
 * Isolated, memoized hardware WebCodecs H.264 canvas player.
 * Never triggers parent React re-renders per frame or per second — video renders
 * directly onto the GPU-backed <canvas> while FPS/size updates stay throttled & shallow-checked.
 */
const H264ScreenCanvas = React.memo(function H264ScreenCanvas({
  api,
  active,
  touchEnabled,
  audioEnabled = true,
  onMeta,
  onActiveChange,
  onInput,
  onRequestKeyframe,
  onNotify,
}) {
  const canvasRef = useRef(null);
  const ctxRef = useRef(null);
  const decoderRef = useRef(null);
  const configuredCodecRef = useRef('');
  const configuredSizeRef = useRef({ w: 0, h: 0 });
  const waitingForKeyRef = useRef(true);
  const cachedSpsRef = useRef(null);
  const dragStartRef = useRef(null);

  // Refs keep callbacks fresh without ever re-subscribing or re-rendering
  const activeRef = useRef(active);
  const touchEnabledRef = useRef(touchEnabled);
  const audioEnabledRef = useRef(audioEnabled);
  const audioCtxRef = useRef(null);
  const nextPlayTimeRef = useRef(0);
  const onMetaRef = useRef(onMeta);
  const onActiveChangeRef = useRef(onActiveChange);
  const onInputRef = useRef(onInput);
  const onRequestKeyframeRef = useRef(onRequestKeyframe);
  const onNotifyRef = useRef(onNotify);

  const hasFrameRef = useRef(false);
  const activeNotifiedRef = useRef(false);
  const lastMetaRef = useRef({ width: 0, height: 0, fps: 0 });
  const lastKeyframeReqRef = useRef(0);

  const [hasFrame, setHasFrame] = useState(false);
  const [ripples, setRipples] = useState([]);
  const [supported] = useState(() => typeof window !== 'undefined' && 'VideoDecoder' in window);

  useEffect(() => {
    activeRef.current = active;
    if (!active) {
      waitingForKeyRef.current = true;
      activeNotifiedRef.current = false;
    }
  }, [active]);

  useEffect(() => {
    touchEnabledRef.current = touchEnabled;
  }, [touchEnabled]);

  useEffect(() => {
    audioEnabledRef.current = audioEnabled;
    if (audioEnabled && audioCtxRef.current?.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
    if (!audioEnabled) {
      nextPlayTimeRef.current = 0;
    }
  }, [audioEnabled]);

  useEffect(() => {
    onMetaRef.current = onMeta;
    onActiveChangeRef.current = onActiveChange;
    onInputRef.current = onInput;
    onRequestKeyframeRef.current = onRequestKeyframe;
    onNotifyRef.current = onNotify;
  });

  const spawnRipple = (normX, normY) => {
    const id = `${Date.now()}-${Math.random()}`;
    setRipples((prev) => [...prev.slice(-3), { id, x: normX * 100, y: normY * 100 }]);
    setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 320);
  };

  useEffect(() => {
    if (!api?.onVideoFrame || !supported) return undefined;

    let decodedFrames = 0;
    let fpsTimerStart = performance.now();

    const safeRequestKeyframe = () => {
      const now = performance.now();
      if (now - lastKeyframeReqRef.current > 800) {
        lastKeyframeReqRef.current = now;
        onRequestKeyframeRef.current?.();
      }
    };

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
                ctxRef.current = canvas.getContext('2d', { desynchronized: true, alpha: false });
              }
              const ctx =
                ctxRef.current ||
                (ctxRef.current = canvas.getContext('2d', { desynchronized: true, alpha: false }));
              if (ctx) ctx.drawImage(frame, 0, 0, fw, fh);

              if (!hasFrameRef.current) {
                hasFrameRef.current = true;
                setHasFrame(true);
              }
            }
          } finally {
            frame.close();
          }

          decodedFrames += 1;
          const now = performance.now();
          if (now - fpsTimerStart >= 1500) {
            const measuredFps = Math.round((decodedFrames * 1000) / (now - fpsTimerStart));
            decodedFrames = 0;
            fpsTimerStart = now;
            const prev = lastMetaRef.current;
            if (prev.width !== width || prev.height !== height || Math.abs(prev.fps - measuredFps) >= 3) {
              const next = { width, height, fps: measuredFps };
              lastMetaRef.current = next;
              onMetaRef.current?.(next);
            }
          }
        },
        error: () => {
          resetDecoder();
          safeRequestKeyframe();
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
      const magic = view.getUint8(0);

      // Live PCM app audio playback (0xD2 magic, 8-byte header + Int16LE mono PCM)
      if (magic === AUDIO_MAGIC) {
        if (!audioEnabledRef.current || bytes.byteLength <= AUDIO_HEADER_SIZE) return;
        const sampleRate = view.getUint16(2, false) || 24000;
        const pcmBytes = bytes.byteLength - AUDIO_HEADER_SIZE;
        const sampleCount = Math.floor(pcmBytes / 2);
        if (sampleCount <= 0) return;

        try {
          if (!audioCtxRef.current) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            audioCtxRef.current = new AudioCtx({ latencyHint: 'interactive' });
          }
          const ctx = audioCtxRef.current;
          if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
          }

          const buffer = ctx.createBuffer(1, sampleCount, sampleRate);
          const channel = buffer.getChannelData(0);
          for (let i = 0; i < sampleCount; i++) {
            channel[i] = view.getInt16(AUDIO_HEADER_SIZE + i * 2, true) / 32768;
          }

          const src = ctx.createBufferSource();
          src.buffer = buffer;
          src.connect(ctx.destination);

          const now = ctx.currentTime;
          if (nextPlayTimeRef.current < now || nextPlayTimeRef.current - now > 0.25) {
            nextPlayTimeRef.current = now + 0.04;
          }
          src.start(nextPlayTimeRef.current);
          nextPlayTimeRef.current += buffer.duration;
        } catch {
          // ignore transient audio glitches
        }
        return;
      }

      if (magic !== MAGIC) return;

      const type = view.getUint8(1);
      const width = view.getUint16(2, false);
      const height = view.getUint16(4, false);
      const timestampMs = view.getUint32(8, false);
      const nal = bytes.subarray(HEADER_SIZE);

      if (!activeNotifiedRef.current) {
        activeNotifiedRef.current = true;
        onActiveChangeRef.current?.(true);
      }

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

        // Only shed load if decode queue genuinely backs up (prevents unnecessary resets)
        if (!isKey && decoder.decodeQueueSize > 10) {
          waitingForKeyRef.current = true;
          safeRequestKeyframe();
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
          const prev = lastMetaRef.current;
          if (prev.width !== width || prev.height !== height) {
            const next = { width, height, fps: prev.fps };
            lastMetaRef.current = next;
            onMetaRef.current?.(next);
          }
        }
      } catch {
        resetDecoder();
        safeRequestKeyframe();
      }
    });

    return () => {
      offVideo();
      resetDecoder();
      ctxRef.current = null;
      if (audioCtxRef.current) {
        try {
          audioCtxRef.current.close();
        } catch {
          // ignore
        }
        audioCtxRef.current = null;
      }
      nextPlayTimeRef.current = 0;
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
    if (!activeRef.current || !touchEnabledRef.current) {
      if (activeRef.current && !touchEnabledRef.current) {
        onNotifyRef.current?.('Enable "Remote Touch Control" in DroidLink SETUP on your phone');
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
    if (!start || !activeRef.current || !touchEnabledRef.current) return;
    const end = getNormalizedPoint(e);
    if (!end) return;
    const dist = Math.hypot(end.x - start.x, end.y - start.y);
    if (dist < 0.025) {
      onInputRef.current?.({ action: 'tap', x: end.x, y: end.y });
    } else {
      const durationMs = Math.max(110, Math.min(900, Date.now() - start.t));
      onInputRef.current?.({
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
            Please update Electron to enable hardware WebCodecs screen mirroring.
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
});

export default H264ScreenCanvas;
