package com.ganesh.connect.service

import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.util.Base64
import android.util.DisplayMetrics
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import com.ganesh.connect.net.ConnectSocketClient
import java.io.ByteArrayOutputStream
import java.util.concurrent.CopyOnWriteArraySet
import kotlin.math.roundToInt

/**
 * Native MediaProjection screen streamer — zero Developer Options, zero adb, zero scrcpy.
 * Sends throttled JPEG frames over the existing authenticated DroidLink WebSocket.
 */
class ScreenMirrorService : Service() {

    private var mediaProjection: MediaProjection? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var imageReader: ImageReader? = null
    private var captureThread: HandlerThread? = null
    private var captureHandler: Handler? = null
    private val mainHandler = Handler(Looper.getMainLooper())

    private var lastFrameAt = 0L
    private var framesSentInWindow = 0
    private var fpsWindowStart = 0L
    private var currentFps = 0
    private var captureWidth = 0
    private var captureHeight = 0
    private var reusableFullBitmap: Bitmap? = null
    private val reusableOut = ByteArrayOutputStream(48 * 1024)

    private val projectionCallback = object : MediaProjection.Callback() {
        override fun onStop() {
            mainHandler.post { stopMirroring("stopped_by_system") }
        }
    }

    private val statusListener: (Boolean, String) -> Unit = { connected, _ ->
        if (!connected && isRunning) {
            stopMirroring("disconnected")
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

                val notif = buildNotification("Sharing your screen with Mac")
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

        val mpm = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        val projection = try {
            mpm.getMediaProjection(resultCode, resultData)
        } catch (e: Exception) {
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
        val scale = MAX_SIDE_PX.toFloat() / maxOf(rawW, rawH).toFloat()
        val targetW = ((rawW * minOf(1f, scale)) / 2f).roundToInt().coerceAtLeast(1) * 2
        val targetH = ((rawH * minOf(1f, scale)) / 2f).roundToInt().coerceAtLeast(1) * 2

        captureWidth = targetW
        captureHeight = targetH

        val thread = HandlerThread("DroidLinkScreenMirror").apply { start() }
        val handler = Handler(thread.looper)
        captureThread = thread
        captureHandler = handler

        // Android 14+ requires registering callback BEFORE createVirtualDisplay()
        projection.registerCallback(projectionCallback, mainHandler)
        mediaProjection = projection

        val reader = ImageReader.newInstance(targetW, targetH, PixelFormat.RGBA_8888, 2)
        imageReader = reader

        fpsWindowStart = System.currentTimeMillis()
        framesSentInWindow = 0
        currentFps = 0

        reader.setOnImageAvailableListener({ ir ->
            val image = try {
                ir.acquireLatestImage()
            } catch (_: Exception) {
                null
            } ?: return@setOnImageAvailableListener

            try {
                val now = System.currentTimeMillis()
                if (now - lastFrameAt < MIN_FRAME_INTERVAL_MS) return@setOnImageAvailableListener
                if (!ConnectSocketClient.isConnected) return@setOnImageAvailableListener
                // Backpressure: drop frame if WebSocket send queue is already backed up
                if (ConnectSocketClient.queuedBytes() > MAX_QUEUE_BYTES) return@setOnImageAvailableListener

                val plane = image.planes[0]
                val buffer = plane.buffer
                buffer.rewind()
                val pixelStride = plane.pixelStride
                val rowStride = plane.rowStride
                val rowPadding = rowStride - pixelStride * image.width
                val bitmapWidth = image.width + (rowPadding / pixelStride)

                val reusable = reusableFullBitmap?.takeIf {
                    !it.isRecycled && it.width == bitmapWidth && it.height == image.height
                } ?: Bitmap.createBitmap(bitmapWidth, image.height, Bitmap.Config.ARGB_8888).also {
                    reusableFullBitmap?.recycle()
                    reusableFullBitmap = it
                }
                reusable.copyPixelsFromBuffer(buffer)

                val frameBitmap = if (bitmapWidth != image.width) {
                    Bitmap.createBitmap(reusable, 0, 0, image.width, image.height)
                } else {
                    reusable
                }

                reusableOut.reset()
                frameBitmap.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, reusableOut)
                if (frameBitmap !== reusable) {
                    frameBitmap.recycle()
                }

                val b64 = Base64.encodeToString(reusableOut.toByteArray(), Base64.NO_WRAP)
                lastFrameAt = now

                framesSentInWindow++
                val elapsed = now - fpsWindowStart
                if (elapsed >= 1000L) {
                    currentFps = ((framesSentInWindow * 1000L) / elapsed).toInt()
                    framesSentInWindow = 0
                    fpsWindowStart = now
                }

                ConnectSocketClient.send(
                    "screen_frame",
                    mapOf(
                        "width" to image.width,
                        "height" to image.height,
                        "fps" to currentFps,
                        "jpeg" to b64
                    )
                )
            } catch (_: Exception) {
                // Skip transient frame errors
            } finally {
                try {
                    image.close()
                } catch (_: Exception) {
                }
            }
        }, handler)

        virtualDisplay = projection.createVirtualDisplay(
            "DroidLinkMirror",
            targetW,
            targetH,
            densityDpi,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
            reader.surface,
            null,
            handler
        )

        isRunning = true
        notifyLocalListeners(true)
        sendStatus(true, "active")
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

    private fun stopMirroring(reason: String) {
        releaseCaptureResources()
        isRunning = false
        notifyLocalListeners(false)
        sendStatus(false, reason)
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun releaseCaptureResources() {
        try {
            virtualDisplay?.release()
        } catch (_: Exception) {
        }
        virtualDisplay = null

        try {
            imageReader?.setOnImageAvailableListener(null, null)
            imageReader?.close()
        } catch (_: Exception) {
        }
        imageReader = null

        try {
            mediaProjection?.unregisterCallback(projectionCallback)
            mediaProjection?.stop()
        } catch (_: Exception) {
        }
        mediaProjection = null

        try {
            captureThread?.quitSafely()
        } catch (_: Exception) {
        }
        captureThread = null
        captureHandler = null

        try {
            reusableFullBitmap?.recycle()
        } catch (_: Exception) {
        }
        reusableFullBitmap = null
    }

    private fun sendStatus(active: Boolean, reason: String) {
        ConnectSocketClient.send(
            "screen_status",
            mapOf(
                "active" to active,
                "width" to captureWidth,
                "height" to captureHeight,
                "touchEnabled" to RemoteControlAccessibilityService.isEnabled(this),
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
        if (isRunning) {
            isRunning = false
            notifyLocalListeners(false)
            sendStatus(false, "destroyed")
        }
        releaseCaptureResources()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        private const val CHANNEL_ID = "droidlink_screen_mirror"
        private const val NOTIFICATION_ID = 202
        private const val ACTION_START = "com.ganesh.connect.action.START_MIRROR"
        private const val ACTION_STOP = "com.ganesh.connect.action.STOP_MIRROR"
        private const val EXTRA_RESULT_CODE = "result_code"
        private const val EXTRA_RESULT_DATA = "result_data"

        private const val MAX_SIDE_PX = 720
        private const val JPEG_QUALITY = 52
        private const val MIN_FRAME_INTERVAL_MS = 60L // ~16 FPS cap with reused bitmap buffer
        private const val MAX_QUEUE_BYTES = 260_000L

        @Volatile
        var isRunning: Boolean = false
            private set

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

        fun stop(context: Context) {
            if (!isRunning) return
            val intent = Intent(context, ScreenMirrorService::class.java).apply {
                action = ACTION_STOP
            }
            context.startService(intent)
        }
    }
}
