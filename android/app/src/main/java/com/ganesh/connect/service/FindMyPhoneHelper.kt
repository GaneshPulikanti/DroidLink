package com.ganesh.connect.service

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.app.NotificationCompat
import com.ganesh.connect.net.ConnectSocketClient

/**
 * Find My Phone helper — plays an unmistakable alarm at max STREAM_ALARM volume
 * even when the phone is on Silent or Vibrate, and auto-stops after 45 seconds.
 */
object FindMyPhoneHelper {
    const val ACTION_STOP_RING = "com.ganesh.connect.action.STOP_RING"
    private const val CHANNEL_ID = "droidlink_find_phone"
    private const val NOTIF_ID = 303
    private const val AUTO_STOP_MS = 45_000L

    private val handler = Handler(Looper.getMainLooper())
    private var mediaPlayer: MediaPlayer? = null
    private var prevAlarmVolume: Int? = null
    private var autoStopRunnable: Runnable? = null

    @Volatile
    var isRinging: Boolean = false
        private set

    fun startRinging(context: Context) {
        val appCtx = context.applicationContext
        handler.post {
            if (isRinging) {
                emitState(true)
                return@post
            }

            try {
                val am = appCtx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
                prevAlarmVolume = am.getStreamVolume(AudioManager.STREAM_ALARM)
                val maxVol = am.getStreamMaxVolume(AudioManager.STREAM_ALARM)
                am.setStreamVolume(AudioManager.STREAM_ALARM, maxVol, 0)

                val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                    ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)

                val mp = MediaPlayer().apply {
                    setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ALARM)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build()
                    )
                    setDataSource(appCtx, uri)
                    isLooping = true
                    prepare()
                    start()
                }
                mediaPlayer = mp
                isRinging = true

                startVibration(appCtx)
                showStopNotification(appCtx)
                emitState(true)

                val autoStop = Runnable { stopRinging(appCtx) }
                autoStopRunnable = autoStop
                handler.postDelayed(autoStop, AUTO_STOP_MS)
            } catch (e: Exception) {
                stopRinging(appCtx)
                ConnectSocketClient.send(
                    "action_ack",
                    mapOf("action" to "ring_phone", "success" to false, "error" to (e.message ?: "Alarm failed"))
                )
            }
        }
    }

    fun stopRinging(context: Context) {
        val appCtx = context.applicationContext
        handler.post {
            autoStopRunnable?.let { handler.removeCallbacks(it) }
            autoStopRunnable = null

            try {
                mediaPlayer?.stop()
            } catch (_: Exception) {
            }
            try {
                mediaPlayer?.release()
            } catch (_: Exception) {
            }
            mediaPlayer = null

            stopVibration(appCtx)

            prevAlarmVolume?.let { prev ->
                try {
                    val am = appCtx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
                    am.setStreamVolume(AudioManager.STREAM_ALARM, prev, 0)
                } catch (_: Exception) {
                }
            }
            prevAlarmVolume = null

            val nm = appCtx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.cancel(NOTIF_ID)

            if (isRinging) {
                isRinging = false
                emitState(false)
            } else {
                emitState(false)
            }
        }
    }

    private fun startVibration(context: Context) {
        try {
            val pattern = longArrayOf(0, 500, 300, 500, 300)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
                vm.defaultVibrator.vibrate(VibrationEffect.createWaveform(pattern, 0))
            } else {
                @Suppress("DEPRECATION")
                val v = context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
                v.vibrate(VibrationEffect.createWaveform(pattern, 0))
            }
        } catch (_: Exception) {
        }
    }

    private fun stopVibration(context: Context) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
                vm.defaultVibrator.cancel()
            } else {
                @Suppress("DEPRECATION")
                val v = context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
                v.cancel()
            }
        } catch (_: Exception) {
        }
    }

    private fun showStopNotification(context: Context) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
            CHANNEL_ID,
            "DroidLink Find My Phone",
            NotificationManager.IMPORTANCE_HIGH
        )
        nm.createNotificationChannel(channel)

        val stopIntent = Intent(context, ConnectForegroundService::class.java).apply {
            action = ACTION_STOP_RING
        }
        val stopPi = PendingIntent.getService(
            context,
            NOTIF_ID,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notif = NotificationCompat.Builder(context, CHANNEL_ID)
            .setContentTitle("Find My Phone is ringing")
            .setContentText("Triggered from your Mac via DroidLink")
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setOngoing(true)
            .addAction(android.R.drawable.ic_media_pause, "Stop Ringing", stopPi)
            .build()
        nm.notify(NOTIF_ID, notif)
    }

    private fun emitState(ringing: Boolean) {
        if (ConnectSocketClient.isConnected) {
            ConnectSocketClient.send("find_phone_state", mapOf("ringing" to ringing))
        }
    }
}
