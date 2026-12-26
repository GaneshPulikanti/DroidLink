package com.ganesh.connect.service

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.ComponentName
import android.content.Context
import android.graphics.Path
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.DisplayMetrics
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import com.ganesh.connect.net.ConnectSocketClient

/**
 * Optional AccessibilityService allowing DroidLink on Mac to send taps, swipes,
 * and Back/Home/Recents actions WITHOUT Developer Options.
 * Strictly gesture-only — does not read screen text or passwords.
 */
class RemoteControlAccessibilityService : AccessibilityService() {

    private val mainHandler = Handler(Looper.getMainLooper())
    private var dimOverlayView: View? = null

    @Volatile
    var isDimmed: Boolean = false
        private set

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
        Log.i(TAG, "RemoteControlAccessibilityService connected")
        notifyTouchStatus(true)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Intentionally empty — we only perform requested gestures & global nav actions
    }

    override fun onInterrupt() {
        // Nothing to clean up
    }

    override fun onDestroy() {
        removeDimOverlayInternal()
        if (instance === this) {
            instance = null
            notifyTouchStatus(false)
        }
        super.onDestroy()
    }

    /**
     * Stealth Dim Mode: attaches a 1x1 transparent TYPE_ACCESSIBILITY_OVERLAY
     * with minimum hardware screen brightness + FLAG_KEEP_SCREEN_ON.
     * Phone looks nearly off on AMOLED while MediaProjection keeps streaming 100% bright frames.
     */
    fun setScreenDim(enabled: Boolean) {
        mainHandler.post {
            if (enabled) {
                if (dimOverlayView != null) {
                    isDimmed = true
                    notifyTouchStatus(true)
                    return@post
                }
                try {
                    val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
                    val view = View(this)
                    val params = WindowManager.LayoutParams(
                        1,
                        1,
                        WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                            WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or
                            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
                            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                        PixelFormat.TRANSLUCENT
                    ).apply {
                        gravity = Gravity.TOP or Gravity.START
                        screenBrightness = 0.001f
                    }
                    wm.addView(view, params)
                    dimOverlayView = view
                    isDimmed = true
                    Log.i(TAG, "Stealth Dim Mode ENABLED")
                } catch (e: Exception) {
                    Log.e(TAG, "Failed to enable Stealth Dim Mode", e)
                    isDimmed = false
                }
            } else {
                removeDimOverlayInternal()
                Log.i(TAG, "Stealth Dim Mode DISABLED")
            }
            notifyTouchStatus(true)
        }
    }

    private fun removeDimOverlayInternal() {
        val view = dimOverlayView ?: run {
            isDimmed = false
            return
        }
        try {
            val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
            wm.removeViewImmediate(view)
        } catch (_: Exception) {
        }
        dimOverlayView = null
        isDimmed = false
    }

    fun performTap(normX: Float, normY: Float, onResult: ((Boolean, String?) -> Unit)? = null) {
        mainHandler.post {
            val (w, h) = getRealScreenSize()
            val x = (normX.coerceIn(0f, 1f) * w)
            val y = (normY.coerceIn(0f, 1f) * h)
            // Small non-zero segment + 80ms press ensures ColorOS / Android 13 registers every tap
            val path = Path().apply {
                moveTo(x, y)
                lineTo((x + 1f).coerceAtMost(w), (y + 1f).coerceAtMost(h))
            }
            val gesture = GestureDescription.Builder()
                .addStroke(GestureDescription.StrokeDescription(path, 0L, 35L))
                .build()
            val dispatched = dispatchGesture(
                gesture,
                object : GestureResultCallback() {
                    override fun onCompleted(gestureDescription: GestureDescription?) {
                        Log.d(TAG, "Tap completed at ($x, $y)")
                        onResult?.invoke(true, null)
                    }

                    override fun onCancelled(gestureDescription: GestureDescription?) {
                        Log.w(TAG, "Tap cancelled at ($x, $y)")
                        onResult?.invoke(false, "Gesture cancelled by system")
                    }
                },
                mainHandler
            )
            if (!dispatched) {
                Log.w(TAG, "dispatchGesture returned false at ($x, $y)")
                onResult?.invoke(false, "dispatchGesture failed")
            }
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
            val x1 = normX1.coerceIn(0f, 1f) * w
            val y1 = normY1.coerceIn(0f, 1f) * h
            val x2 = normX2.coerceIn(0f, 1f) * w
            val y2 = normY2.coerceIn(0f, 1f) * h
            val path = Path().apply {
                moveTo(x1, y1)
                lineTo(x2, y2)
            }
            val dur = durationMs.coerceIn(100L, 1200L)
            val gesture = GestureDescription.Builder()
                .addStroke(GestureDescription.StrokeDescription(path, 0L, dur))
                .build()
            val dispatched = dispatchGesture(
                gesture,
                object : GestureResultCallback() {
                    override fun onCompleted(gestureDescription: GestureDescription?) {
                        Log.d(TAG, "Swipe completed ($x1,$y1)->($x2,$y2)")
                        onResult?.invoke(true, null)
                    }

                    override fun onCancelled(gestureDescription: GestureDescription?) {
                        Log.w(TAG, "Swipe cancelled")
                        onResult?.invoke(false, "Swipe cancelled by system")
                    }
                },
                mainHandler
            )
            if (!dispatched) {
                onResult?.invoke(false, "dispatchGesture failed")
            }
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
            val b = wm.currentWindowMetrics.bounds
            b.width().toFloat() to b.height().toFloat()
        } else {
            val dm = DisplayMetrics()
            @Suppress("DEPRECATION")
            wm.defaultDisplay.getRealMetrics(dm)
            dm.widthPixels.toFloat() to dm.heightPixels.toFloat()
        }
    }

    private fun notifyTouchStatus(enabled: Boolean) {
        if (ConnectSocketClient.isConnected) {
            ConnectSocketClient.send(
                "screen_status",
                mapOf(
                    "active" to ScreenMirrorService.isRunning,
                    "touchEnabled" to enabled,
                    "dimmed" to isDimmed,
                    "reason" to "touch_status"
                )
            )
        }
    }

    companion object {
        private const val TAG = "DroidLinkTouch"

        @Volatile
        var instance: RemoteControlAccessibilityService? = null
            private set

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
