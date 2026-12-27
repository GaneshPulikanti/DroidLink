package com.ganesh.connect.service

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.ComponentName
import android.content.Context
import android.graphics.Path
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.DisplayMetrics
import android.util.Log
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import com.ganesh.connect.net.ConnectSocketClient
import java.util.ArrayDeque

/**
 * Optional AccessibilityService allowing DroidLink on Mac to send taps, long-presses,
 * swipes, and Back/Home/Recents actions WITHOUT Developer Options.
 * Strictly gesture-only — does not read screen text or passwords.
 */
class RemoteControlAccessibilityService : AccessibilityService() {

    private val mainHandler = Handler(Looper.getMainLooper())
    private val gestureQueue = ArrayDeque<QueuedGesture>()
    private var gestureInFlight = false

    private data class QueuedGesture(
        val label: String,
        val gesture: GestureDescription,
        val onResult: ((Boolean, String?) -> Unit)?
    )

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
        val (w, h) = getRealScreenSize()
        Log.i(TAG, "RemoteControlAccessibilityService connected (screen=${w.toInt()}x${h.toInt()})")
        notifyTouchStatus(true)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Intentionally empty — we only perform requested gestures & global nav actions
    }

    override fun onInterrupt() {
        // Nothing to clean up
    }

    override fun onDestroy() {
        gestureQueue.clear()
        gestureInFlight = false
        if (instance === this) {
            instance = null
            notifyTouchStatus(false)
        }
        super.onDestroy()
    }

    private fun enqueueGesture(
        label: String,
        gesture: GestureDescription,
        onResult: ((Boolean, String?) -> Unit)?
    ) {
        // Keep queue short so rapid clicks never build lag, while preventing
        // Android from cancelling an in-flight tap before it registers.
        if (gestureQueue.size >= MAX_QUEUE_SIZE) {
            val dropped = gestureQueue.pollFirst()
            dropped?.onResult?.invoke(false, "Dropped stale gesture")
        }
        gestureQueue.addLast(QueuedGesture(label, gesture, onResult))
        drainNextGesture()
    }

    private fun drainNextGesture() {
        if (gestureInFlight) return
        val next = gestureQueue.pollFirst() ?: return
        gestureInFlight = true

        val safetyReset = Runnable {
            if (gestureInFlight) {
                Log.w(TAG, "Gesture callback timeout for ${next.label} — releasing queue")
                gestureInFlight = false
                drainNextGesture()
            }
        }
        mainHandler.postDelayed(safetyReset, 1_600L)

        val dispatched = try {
            dispatchGesture(
                next.gesture,
                object : GestureResultCallback() {
                    override fun onCompleted(gestureDescription: GestureDescription?) {
                        mainHandler.removeCallbacks(safetyReset)
                        gestureInFlight = false
                        Log.d(TAG, "${next.label} completed")
                        next.onResult?.invoke(true, null)
                        drainNextGesture()
                    }

                    override fun onCancelled(gestureDescription: GestureDescription?) {
                        mainHandler.removeCallbacks(safetyReset)
                        gestureInFlight = false
                        Log.w(TAG, "${next.label} cancelled")
                        next.onResult?.invoke(false, "Gesture cancelled by system")
                        drainNextGesture()
                    }
                },
                mainHandler
            )
        } catch (e: Exception) {
            Log.e(TAG, "dispatchGesture threw for ${next.label}", e)
            false
        }

        if (!dispatched) {
            mainHandler.removeCallbacks(safetyReset)
            gestureInFlight = false
            Log.w(TAG, "dispatchGesture returned false for ${next.label}")
            next.onResult?.invoke(false, "dispatchGesture failed")
            drainNextGesture()
        }
    }

    fun performTap(
        normX: Float,
        normY: Float,
        durationMs: Long = 55L,
        onResult: ((Boolean, String?) -> Unit)? = null
    ) {
        mainHandler.post {
            val (w, h) = getRealScreenSize()
            val x = (normX.coerceIn(0f, 1f) * (w - 2f)).coerceIn(1f, (w - 2f).coerceAtLeast(1f))
            val y = (normY.coerceIn(0f, 1f) * (h - 2f)).coerceIn(1f, (h - 2f).coerceAtLeast(1f))
            val dur = durationMs.coerceIn(50L, 1200L)
            // Tiny 0.5px horizontal segment + >=50ms press registers cleanly on ColorOS 13
            val path = Path().apply {
                moveTo(x, y)
                lineTo((x + 0.5f).coerceAtMost(w - 1f), y)
            }
            val gesture = GestureDescription.Builder()
                .addStroke(GestureDescription.StrokeDescription(path, 0L, dur))
                .build()
            enqueueGesture("Tap(${x.toInt()},${y.toInt()},${dur}ms)", gesture, onResult)
        }
    }

    fun performSwipe(
        normX1: Float,
        normY1: Float,
        normX2: Float,
        normY2: Float,
        durationMs: Long,
        onResult: ((Boolean, String?) -> Unit)? = null
    ) {
        mainHandler.post {
            val (w, h) = getRealScreenSize()
            val maxX = (w - 2f).coerceAtLeast(1f)
            val maxY = (h - 2f).coerceAtLeast(1f)
            val x1 = (normX1.coerceIn(0f, 1f) * maxX).coerceIn(1f, maxX)
            val y1 = (normY1.coerceIn(0f, 1f) * maxY).coerceIn(1f, maxY)
            val x2 = (normX2.coerceIn(0f, 1f) * maxX).coerceIn(1f, maxX)
            val y2 = (normY2.coerceIn(0f, 1f) * maxY).coerceIn(1f, maxY)
            val path = Path().apply {
                moveTo(x1, y1)
                lineTo(x2, y2)
            }
            val dur = durationMs.coerceIn(110L, 1200L)
            val gesture = GestureDescription.Builder()
                .addStroke(GestureDescription.StrokeDescription(path, 0L, dur))
                .build()
            enqueueGesture("Swipe(${x1.toInt()},${y1.toInt()}->${x2.toInt()},${y2.toInt()},${dur}ms)", gesture, onResult)
        }
    }

    fun performNavAction(action: String, onResult: ((Boolean, String?) -> Unit)? = null) {
        mainHandler.post {
            val ok = when (action) {
                "back" -> performGlobalAction(GLOBAL_ACTION_BACK)
                "home" -> performGlobalAction(GLOBAL_ACTION_HOME)
                "recents" -> performGlobalAction(GLOBAL_ACTION_RECENTS)
                else -> false
            }
            Log.d(TAG, "Nav action '$action' -> $ok")
            onResult?.invoke(ok, if (ok) null else "Global action failed: $action")
        }
    }

    private fun getRealScreenSize(): Pair<Float, Float> {
        val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val b = wm.maximumWindowMetrics.bounds
            b.width().toFloat() to b.height().toFloat()
        } else {
            val dm = DisplayMetrics()
            @Suppress("DEPRECATION")
            wm.defaultDisplay.getRealMetrics(dm)
            dm.widthPixels.toFloat() to dm.heightPixels.toFloat()
        }
    }

    fun disableForBanking() {
        mainHandler.post {
            Log.i(TAG, "Disabling RemoteControlAccessibilityService for banking/UPI apps")
            notifyTouchStatus(false, "paused_for_banking")
            instance = null
            disableSelf()
        }
    }

    private fun notifyTouchStatus(enabled: Boolean, reason: String = "touch_status") {
        if (ConnectSocketClient.isConnected) {
            ConnectSocketClient.send(
                "screen_status",
                mapOf(
                    "active" to ScreenMirrorService.isRunning,
                    "touchEnabled" to enabled,
                    "reason" to reason
                )
            )
        }
    }

    companion object {
        private const val TAG = "DroidLinkTouch"
        private const val MAX_QUEUE_SIZE = 6

        @Volatile
        var instance: RemoteControlAccessibilityService? = null
            private set

        fun pauseForBanking(): Boolean {
            val svc = instance ?: return false
            svc.disableForBanking()
            return true
        }

        fun isEnabled(context: Context): Boolean {
            if (instance != null) return true
            val enabled = Settings.Secure.getString(
                context.contentResolver,
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
            ) ?: return false
            val expected = ComponentName(context, RemoteControlAccessibilityService::class.java).flattenToString()
            return enabled.contains(expected, ignoreCase = true)
        }
    }
}
