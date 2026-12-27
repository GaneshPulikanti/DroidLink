package com.ganesh.connect.service

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioPlaybackCaptureConfiguration
import android.media.AudioRecord
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.util.DisplayMetrics
import android.util.Log
import android.view.Surface
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.ganesh.connect.net.ConnectSocketClient
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.roundToInt

/**
 * Zero-copy hardware H.264 screen streamer:
 *   MediaProjection -> VirtualDisplay -> MediaCodec (video/avc InputSurface) -> Binary WebSocket
 *
 * Binary packet layout (12-byte big-endian header + raw Annex-B H.264 bytes):
 *   [0]     magic = 0xD1
 *   [1]     type  = 0x01 (CONFIG/SPS+PPS) | 0x02 (KEYFRAME/IDR) | 0x03 (DELTA)
 *   [2..3]  width  (uint16)
 *   [4..5]  height (uint16)
 *   [6..7]  fps    (uint16)
 *   [8..11] timestampMs (uint32)
 */
class ScreenMirrorService : Service() {

    private var mediaProjection: MediaProjection? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var encoder: MediaCodec? = null
    private var inputSurface: Surface? = null
    private var drainThread: Thread? = null
    private var audioRecord: AudioRecord? = null
    private var audioThread: Thread? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private val stopping = AtomicBoolean(false)

    @Volatile
    private var audioStreamingActive = false

    @Volatile
    private var keyframeRequested = false
    @Volatile
    private var streamPaused = false
    @Volatile
    private var wasStreamingBeforeDisconnect = false
    private var cachedConfig: ByteArray? = null
    private var captureWidth = 0
    private var captureHeight = 0

    private var framesSentInWindow = 0
    private var fpsWindowStart = 0L
    private var currentFps = 0

    private val projectionCallback = object : MediaProjection.Callback() {
        override fun onStop() {
            mainHandler.post { stopMirroring("stopped_by_system") }
        }
    }

    private val statusListener: (Boolean, String) -> Unit = { connected, _ ->
        if (!connected && isSessionAlive && !streamPaused) {
            // Keep MediaProjection alive in zero-bandwidth Standby so reconnecting
            // never forces the user to tap "Start now" again!
            wasStreamingBeforeDisconnect = true
            pauseMirroring("standby_disconnected")
        } else if (connected && isSessionAlive && streamPaused && wasStreamingBeforeDisconnect) {
            wasStreamingBeforeDisconnect = false
            resumeMirroring("auto_resumed")
        }
    }

    override fun onCreate() {
        super.onCreate()
        createChannel()
        ConnectSocketClient.addStatusListener(statusListener)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopMirroring("stopped_by_user")
                return START_NOT_STICKY
            }
            ACTION_PAUSE -> {
                wasStreamingBeforeDisconnect = false
                pauseMirroring("paused_by_user")
                return START_STICKY
            }
            ACTION_RESUME -> {
                wasStreamingBeforeDisconnect = false
                resumeMirroring("resumed_by_user")
                return START_STICKY
            }
            ACTION_KEYFRAME -> {
                keyframeRequested = true
                if (!streamPaused) requestSyncFrameNow()
                return START_STICKY
            }
            ACTION_START -> {
                val resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED)
                val resultData = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableExtra(EXTRA_RESULT_DATA, Intent::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableExtra(EXTRA_RESULT_DATA)
                }

                if (resultCode != Activity.RESULT_OK || resultData == null) {
                    sendStatus(false, "permission_denied")
                    stopSelf()
                    return START_NOT_STICKY
                }

                val notif = buildNotification("Streaming HD H.264 screen to Mac")
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(
                        NOTIFICATION_ID,
                        notif,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
                    )
                } else {
                    startForeground(NOTIFICATION_ID, notif)
                }

                startCapture(resultCode, resultData)
            }
        }
        return START_NOT_STICKY
    }

    private fun startCapture(resultCode: Int, resultData: Intent) {
        releaseCaptureResources()
        stopping.set(false)
        cachedConfig = null
        keyframeRequested = false

        val mpm = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        val projection = try {
            mpm.getMediaProjection(resultCode, resultData)
        } catch (e: Exception) {
            Log.e(TAG, "getMediaProjection failed", e)
            sendStatus(false, e.message ?: "projection_failed")
            stopSelf()
            return
        }

        if (projection == null) {
            sendStatus(false, "projection_null")
            stopSelf()
            return
        }

        val (rawW, rawH, densityDpi) = getDisplayInfo()
        val scale = minOf(1f, MAX_LONG_SIDE_PX.toFloat() / maxOf(rawW, rawH).toFloat())
        // Round to multiples of 16 for universal hardware H.264 encoder compatibility
        val targetW = (((rawW * scale) / 16f).roundToInt().coerceAtLeast(20)) * 16
        val targetH = (((rawH * scale) / 16f).roundToInt().coerceAtLeast(20)) * 16
        captureWidth = targetW
        captureHeight = targetH

        val codec = try {
            createConfiguredEncoder(targetW, targetH)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to configure H.264 encoder", e)
            projection.stop()
            sendStatus(false, "encoder_failed: ${e.message}")
            stopSelf()
            return
        }

        val surface = codec.createInputSurface()
        codec.start()

        encoder = codec
        inputSurface = surface

        // Android 14+ requires registering callback BEFORE createVirtualDisplay()
        projection.registerCallback(projectionCallback, mainHandler)
        mediaProjection = projection

        val vdThread = HandlerThread("DroidLinkVD").apply { start() }
        virtualDisplay = projection.createVirtualDisplay(
            "DroidLinkH264",
            targetW,
            targetH,
            densityDpi,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
            surface,
            null,
            Handler(vdThread.looper)
        )

        isRunning = true
        isSessionAlive = true
        streamPaused = false
        notifyLocalListeners(true)
        sendStatus(true, "active")

        fpsWindowStart = System.currentTimeMillis()
        framesSentInWindow = 0
        currentFps = 0

        drainThread = Thread({
            drainLoop(codec, targetW, targetH)
            vdThread.quitSafely()
        }, "DroidLinkH264Drain").apply { start() }

        startAudioCapture(projection)

        Log.i(TAG, "Started zero-copy H.264 mirror ${targetW}x${targetH} @ ${TARGET_FPS}fps ${BITRATE_BPS / 1000}kbps (audio=$audioStreamingActive)")
    }

    @SuppressLint("MissingPermission")
    private fun startAudioCapture(projection: MediaProjection) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
        val hasPerm = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
        if (!hasPerm) {
            Log.w(TAG, "RECORD_AUDIO not granted — mirroring video without app audio")
            audioStreamingActive = false
            return
        }

        try {
            val config = AudioPlaybackCaptureConfiguration.Builder(projection)
                .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
                .addMatchingUsage(AudioAttributes.USAGE_GAME)
                .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
                .build()

            val format = AudioFormat.Builder()
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setSampleRate(AUDIO_SAMPLE_RATE)
                .setChannelMask(AudioFormat.CHANNEL_IN_MONO)
                .build()

            val minBuf = AudioRecord.getMinBufferSize(
                AUDIO_SAMPLE_RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT
            )
            if (minBuf <= 0) return

            val recorder = AudioRecord.Builder()
                .setAudioFormat(format)
                .setBufferSizeInBytes(maxOf(minBuf, AUDIO_CHUNK_BYTES * 4))
                .setAudioPlaybackCaptureConfig(config)
                .build()

            recorder.startRecording()
            audioRecord = recorder
            audioStreamingActive = true
            sendStatus(true, "active")

            audioThread = Thread({
                val pcm = ByteArray(AUDIO_CHUNK_BYTES)
                while (!stopping.get()) {
                    val read = try {
                        recorder.read(pcm, 0, pcm.size)
                    } catch (_: Exception) {
                        break
                    }
                    if (read <= 0) continue
                    if (streamPaused || !audioEnabled || !ConnectSocketClient.isConnected) continue
                    if (ConnectSocketClient.queuedBytes() > AUDIO_MAX_QUEUE_BYTES) continue

                    val pkt = ByteBuffer.allocate(AUDIO_HEADER_SIZE + read).apply {
                        order(ByteOrder.BIG_ENDIAN)
                        put(AUDIO_MAGIC)
                        put(1.toByte()) // mono
                        putShort(AUDIO_SAMPLE_RATE.toShort())
                        putInt((System.currentTimeMillis() and 0xFFFFFFFFL).toInt())
                        put(pcm, 0, read)
                    }
                    ConnectSocketClient.sendBinary(pkt.array())
                }
            }, "DroidLinkAudio").apply { start() }
        } catch (e: Exception) {
            Log.w(TAG, "AudioPlaybackCapture unavailable: ${e.message}")
            audioStreamingActive = false
        }
    }

    private fun createConfiguredEncoder(width: Int, height: Int): MediaCodec {
        val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
            setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
            setInteger(MediaFormat.KEY_BIT_RATE, BITRATE_BPS)
            setInteger(MediaFormat.KEY_FRAME_RATE, TARGET_FPS)
            setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, I_FRAME_INTERVAL_SEC)
            // Keep video crisp and low-latency with no B-frame reordering
            try {
                setInteger(MediaFormat.KEY_PROFILE, MediaCodecInfo.CodecProfileLevel.AVCProfileBaseline)
                setInteger(MediaFormat.KEY_LEVEL, MediaCodecInfo.CodecProfileLevel.AVCLevel31)
            } catch (_: Exception) {
            }
            try {
                setInteger(MediaFormat.KEY_BITRATE_MODE, MediaCodecInfo.EncoderCapabilities.BITRATE_MODE_CBR)
            } catch (_: Exception) {
            }
            try {
                setInteger(MediaFormat.KEY_PRIORITY, 0) // Realtime priority
            } catch (_: Exception) {
            }
            try {
                setInteger(MediaFormat.KEY_LATENCY, 0) // Zero encoder lookahead buffering
            } catch (_: Exception) {
            }
            // Repeat SPS/PPS before every keyframe if supported
            try {
                setInteger("prepend-sps-pps-to-idr-frames", 1)
            } catch (_: Exception) {
            }
            // Emit periodic refresh frames even on static screens so late joiners see immediately
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                try {
                    setLong(MediaFormat.KEY_REPEAT_PREVIOUS_FRAME_AFTER, 100_000L) // 100ms
                } catch (_: Exception) {
                }
            }
        }

        val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
        codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
        return codec
    }

    private fun drainLoop(codec: MediaCodec, width: Int, height: Int) {
        val info = MediaCodec.BufferInfo()
        var needsKeyframe = false

        while (!stopping.get()) {
            val outIndex = try {
                codec.dequeueOutputBuffer(info, 15_000L)
            } catch (_: Exception) {
                break
            }

            if (outIndex < 0) {
                if (keyframeRequested && !stopping.get()) {
                    keyframeRequested = false
                    requestSyncFrameNow()
                }
                continue
            }

            try {
                val outBuf = codec.getOutputBuffer(outIndex) ?: continue
                if (info.size <= 0) continue

                outBuf.position(info.offset)
                outBuf.limit(info.offset + info.size)

                val payload = ByteArray(info.size)
                outBuf.get(payload)

                val isConfig = (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0
                val isKey = (info.flags and MediaCodec.BUFFER_FLAG_KEY_FRAME) != 0

                if (isConfig) {
                    cachedConfig = payload
                    Log.i(TAG, "Emitting H.264 CONFIG ${payload.size}B (${width}x${height})")
                    if (!streamPaused) {
                        sendVideoPacket(TYPE_CONFIG, width, height, currentFps, info.presentationTimeUs / 1000L, payload)
                    }
                    continue
                }

                if (streamPaused || !ConnectSocketClient.isConnected) continue

                val queued = ConnectSocketClient.queuedBytes()
                if (!isKey && (queued > MAX_QUEUE_BYTES || needsKeyframe)) {
                    // Drop delta frame rather than building lag; recover cleanly on next IDR keyframe
                    if (!needsKeyframe) {
                        needsKeyframe = true
                        requestSyncFrameNow()
                    }
                    continue
                }

                val dataToSend = if (isKey) {
                    needsKeyframe = false
                    val cfg = cachedConfig
                    if (cfg != null && !startsWithSps(payload)) {
                        ByteArray(cfg.size + payload.size).also {
                            System.arraycopy(cfg, 0, it, 0, cfg.size)
                            System.arraycopy(payload, 0, it, cfg.size, payload.size)
                        }
                    } else {
                        payload
                    }
                } else {
                    payload
                }

                val type = if (isKey) TYPE_KEYFRAME else TYPE_DELTA
                val sent = sendVideoPacket(type, width, height, currentFps, info.presentationTimeUs / 1000L, dataToSend)

                if (sent) {
                    val now = System.currentTimeMillis()
                    framesSentInWindow++
                    val elapsed = now - fpsWindowStart
                    if (elapsed >= 1000L) {
                        currentFps = ((framesSentInWindow * 1000L) / elapsed).toInt()
                        framesSentInWindow = 0
                        fpsWindowStart = now
                    }
                }

                if (keyframeRequested) {
                    keyframeRequested = false
                    requestSyncFrameNow()
                }
            } catch (_: Exception) {
                // Skip transient buffer errors
            } finally {
                try {
                    codec.releaseOutputBuffer(outIndex, false)
                } catch (_: Exception) {
                }
            }
        }
    }

    private fun startsWithSps(bytes: ByteArray): Boolean {
        if (bytes.size < 5) return false
        return bytes[0].toInt() == 0 && bytes[1].toInt() == 0 &&
            ((bytes[2].toInt() == 0 && bytes[3].toInt() == 1 && (bytes[4].toInt() and 0x1F) == 7) ||
                (bytes[2].toInt() == 1 && (bytes[3].toInt() and 0x1F) == 7))
    }

    private fun sendVideoPacket(
        type: Byte,
        width: Int,
        height: Int,
        fps: Int,
        timestampMs: Long,
        nalBytes: ByteArray
    ): Boolean {
        val packet = ByteBuffer.allocate(HEADER_SIZE + nalBytes.size)
        packet.order(ByteOrder.BIG_ENDIAN)
        packet.put(MAGIC)
        packet.put(type)
        packet.putShort(width.toShort())
        packet.putShort(height.toShort())
        packet.putShort(fps.coerceIn(0, 65535).toShort())
        packet.putInt((timestampMs and 0xFFFFFFFFL).toInt())
        packet.put(nalBytes)
        return ConnectSocketClient.sendBinary(packet.array())
    }

    private fun requestSyncFrameNow() {
        try {
            val params = Bundle().apply {
                putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0)
            }
            encoder?.setParameters(params)
        } catch (_: Exception) {
        }
    }

    private fun getDisplayInfo(): Triple<Int, Int, Int> {
        val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        val density = resources.displayMetrics.densityDpi
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val bounds = wm.currentWindowMetrics.bounds
            Triple(bounds.width(), bounds.height(), density)
        } else {
            val dm = DisplayMetrics()
            @Suppress("DEPRECATION")
            wm.defaultDisplay.getRealMetrics(dm)
            Triple(dm.widthPixels, dm.heightPixels, dm.densityDpi)
        }
    }

    private fun pauseMirroring(reason: String) {
        if (!isSessionAlive || streamPaused) return
        streamPaused = true
        isRunning = false
        // Detach VirtualDisplay surface so GPU/encoder stop burning power while preserving MediaProjection
        try {
            virtualDisplay?.surface = null
        } catch (_: Exception) {
        }
        val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(NOTIFICATION_ID, buildNotification("Standby — ready to resume instantly (no prompt)"))
        notifyLocalListeners(false)
        sendStatus(false, reason)
        Log.i(TAG, "Screen mirror paused into Standby ($reason)")
    }

    private fun resumeMirroring(reason: String) {
        if (!isSessionAlive) return
        if (!streamPaused && isRunning) {
            cachedConfig?.let {
                sendVideoPacket(TYPE_CONFIG, captureWidth, captureHeight, currentFps, System.currentTimeMillis(), it)
            }
            requestSyncFrameNow()
            sendStatus(true, "already_running")
            return
        }
        streamPaused = false
        isRunning = true
        try {
            inputSurface?.let { virtualDisplay?.surface = it }
        } catch (_: Exception) {
        }
        val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(NOTIFICATION_ID, buildNotification("Streaming HD H.264 screen to Mac"))
        notifyLocalListeners(true)
        sendStatus(true, reason)
        cachedConfig?.let {
            sendVideoPacket(TYPE_CONFIG, captureWidth, captureHeight, currentFps, System.currentTimeMillis(), it)
        }
        requestSyncFrameNow()
        Log.i(TAG, "Screen mirror resumed instantly without prompt ($reason)")
    }

    private fun stopMirroring(reason: String) {
        if (!stopping.compareAndSet(false, true) && !isSessionAlive && !isRunning) return
        releaseCaptureResources()
        isRunning = false
        isSessionAlive = false
        streamPaused = false
        wasStreamingBeforeDisconnect = false
        notifyLocalListeners(false)
        sendStatus(false, reason)
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun releaseCaptureResources() {
        stopping.set(true)
        audioStreamingActive = false
        try {
            audioRecord?.stop()
        } catch (_: Exception) {
        }
        try {
            audioThread?.join(300)
        } catch (_: Exception) {
        }
        audioThread = null
        try {
            audioRecord?.release()
        } catch (_: Exception) {
        }
        audioRecord = null

        try {
            drainThread?.join(400)
        } catch (_: Exception) {
        }
        drainThread = null

        try {
            virtualDisplay?.release()
        } catch (_: Exception) {
        }
        virtualDisplay = null

        try {
            encoder?.stop()
        } catch (_: Exception) {
        }
        try {
            encoder?.release()
        } catch (_: Exception) {
        }
        encoder = null

        try {
            inputSurface?.release()
        } catch (_: Exception) {
        }
        inputSurface = null

        try {
            mediaProjection?.unregisterCallback(projectionCallback)
            mediaProjection?.stop()
        } catch (_: Exception) {
        }
        mediaProjection = null
    }

    private fun sendStatus(active: Boolean, reason: String) {
        ConnectSocketClient.send(
            "screen_status",
            mapOf(
                "active" to active,
                "codec" to "h264",
                "width" to captureWidth,
                "height" to captureHeight,
                "touchEnabled" to RemoteControlAccessibilityService.isEnabled(this),
                "audioAvailable" to audioStreamingActive,
                "audioEnabled" to audioEnabled,
                "reason" to reason
            )
        )
    }

    private fun createChannel() {
        val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
            CHANNEL_ID,
            "DroidLink Screen Mirror",
            NotificationManager.IMPORTANCE_LOW
        )
        nm.createNotificationChannel(channel)
    }

    private fun buildNotification(text: String): Notification {
        val stopIntent = Intent(this, ScreenMirrorService::class.java).apply {
            action = ACTION_STOP
        }
        val stopPi = PendingIntent.getService(
            this,
            202,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("DroidLink Screen Mirror")
            .setContentText(text)
            .setSmallIcon(android.R.drawable.ic_menu_view)
            .setOngoing(true)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop", stopPi)
            .build()
    }

    override fun onDestroy() {
        ConnectSocketClient.removeStatusListener(statusListener)
        if (isRunning || isSessionAlive) {
            isRunning = false
            isSessionAlive = false
            streamPaused = false
            notifyLocalListeners(false)
            sendStatus(false, "destroyed")
        }
        releaseCaptureResources()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        private const val TAG = "DroidLinkH264"
        private const val CHANNEL_ID = "droidlink_screen_mirror"
        private const val NOTIFICATION_ID = 202
        private const val ACTION_START = "com.ganesh.connect.action.START_MIRROR"
        private const val ACTION_PAUSE = "com.ganesh.connect.action.PAUSE_MIRROR"
        private const val ACTION_RESUME = "com.ganesh.connect.action.RESUME_MIRROR"
        private const val ACTION_STOP = "com.ganesh.connect.action.STOP_MIRROR"
        private const val ACTION_KEYFRAME = "com.ganesh.connect.action.REQUEST_KEYFRAME"
        private const val EXTRA_RESULT_CODE = "result_code"
        private const val EXTRA_RESULT_DATA = "result_data"

        private const val MAGIC: Byte = 0xD1.toByte()
        private const val AUDIO_MAGIC: Byte = 0xD2.toByte()
        private const val TYPE_CONFIG: Byte = 0x01
        private const val TYPE_KEYFRAME: Byte = 0x02
        private const val TYPE_DELTA: Byte = 0x03
        private const val HEADER_SIZE = 12
        private const val AUDIO_HEADER_SIZE = 8
        private const val AUDIO_SAMPLE_RATE = 24_000
        private const val AUDIO_CHUNK_BYTES = 1_920 // 40ms of 24kHz mono 16-bit PCM
        private const val AUDIO_MAX_QUEUE_BYTES = 140_000L

        private const val MAX_LONG_SIDE_PX = 1280 // Crisp 576x1280 on 1080x2400 phones
        private const val BITRATE_BPS = 2_500_000 // 2.5 Mbps crisp UI/text without saturating Wi-Fi
        private const val TARGET_FPS = 30
        private const val I_FRAME_INTERVAL_SEC = 1
        private const val MAX_QUEUE_BYTES = 180_000L // Tight backpressure cap for low latency

        @Volatile
        var isRunning: Boolean = false
            private set

        @Volatile
        var isSessionAlive: Boolean = false
            private set

        @Volatile
        var audioEnabled: Boolean = true

        private val stateListeners = CopyOnWriteArraySet<(Boolean) -> Unit>()

        fun addStateListener(listener: (Boolean) -> Unit) {
            stateListeners.add(listener)
            listener(isRunning)
        }

        fun removeStateListener(listener: (Boolean) -> Unit) {
            stateListeners.remove(listener)
        }

        private fun notifyLocalListeners(active: Boolean) {
            val main = Handler(Looper.getMainLooper())
            main.post { stateListeners.forEach { it(active) } }
        }

        fun start(context: Context, resultCode: Int, data: Intent) {
            val intent = Intent(context, ScreenMirrorService::class.java).apply {
                action = ACTION_START
                putExtra(EXTRA_RESULT_CODE, resultCode)
                putExtra(EXTRA_RESULT_DATA, data)
            }
            context.startForegroundService(intent)
        }

        fun requestKeyframe(context: Context) {
            if (!isRunning) return
            val intent = Intent(context, ScreenMirrorService::class.java).apply {
                action = ACTION_KEYFRAME
            }
            context.startService(intent)
        }

        fun pause(context: Context) {
            if (!isSessionAlive) return
            val intent = Intent(context, ScreenMirrorService::class.java).apply {
                action = ACTION_PAUSE
            }
            context.startService(intent)
        }

        fun resume(context: Context) {
            if (!isSessionAlive) return
            val intent = Intent(context, ScreenMirrorService::class.java).apply {
                action = ACTION_RESUME
            }
            context.startService(intent)
        }

        fun stop(context: Context) {
            if (!isRunning && !isSessionAlive) return
            val intent = Intent(context, ScreenMirrorService::class.java).apply {
                action = ACTION_STOP
            }
            context.startService(intent)
        }
    }
}
