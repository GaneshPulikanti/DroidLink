package com.ganesh.connect.service

import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Base64
import com.ganesh.connect.net.ConnectSocketClient
import java.io.ByteArrayOutputStream

/**
 * Tracks active media sessions (Spotify, YouTube Music, Apple Music, JioSaavn, etc.)
 * using the already-granted NotificationListenerService component — zero extra permissions.
 * Includes album cover art retrieval (cached per track), live position, and seek control.
 */
object MediaSessionHelper {
    private const val ART_MAX_PX = 280
    private const val ART_JPEG_QUALITY = 74

    private val mainHandler = Handler(Looper.getMainLooper())
    private var appContext: Context? = null
    private var sessionManager: MediaSessionManager? = null
    private var activeController: MediaController? = null
    private var registered = false

    private var lastArtKey: String = ""
    private var lastArtBase64: String = ""

    private val controllerCallback = object : MediaController.Callback() {
        override fun onMetadataChanged(metadata: MediaMetadata?) {
            pushState(forceArt = true)
        }

        override fun onPlaybackStateChanged(state: PlaybackState?) {
            pushState(forceArt = false)
        }

        override fun onSessionDestroyed() {
            refreshController()
            pushState(forceArt = true)
        }
    }

    private val sessionsListener = MediaSessionManager.OnActiveSessionsChangedListener { controllers ->
        bindBestController(controllers)
        pushState(forceArt = true)
    }

    fun start(listenerService: ConnectNotificationListener) {
        val ctx = listenerService.applicationContext
        appContext = ctx
        if (registered) {
            refreshController()
            pushState(forceArt = true)
            return
        }
        try {
            val msm = ctx.getSystemService(Context.MEDIA_SESSION_SERVICE) as MediaSessionManager
            sessionManager = msm
            val component = ComponentName(ctx, ConnectNotificationListener::class.java)
            msm.addOnActiveSessionsChangedListener(sessionsListener, component, mainHandler)
            registered = true
            bindBestController(msm.getActiveSessions(component))
            pushState(forceArt = true)
        } catch (_: Exception) {
            // Notification access not yet bound
        }
    }

    fun stop() {
        try {
            activeController?.unregisterCallback(controllerCallback)
        } catch (_: Exception) {
        }
        activeController = null
        try {
            sessionManager?.removeOnActiveSessionsChangedListener(sessionsListener)
        } catch (_: Exception) {
        }
        registered = false
    }

    private fun refreshController() {
        val ctx = appContext ?: return
        val msm = sessionManager ?: return
        try {
            val component = ComponentName(ctx, ConnectNotificationListener::class.java)
            bindBestController(msm.getActiveSessions(component))
        } catch (_: Exception) {
        }
    }

    private fun bindBestController(controllers: List<MediaController>?) {
        val list = controllers.orEmpty()
        val best = list.firstOrNull {
            it.playbackState?.state == PlaybackState.STATE_PLAYING
        } ?: list.firstOrNull()

        if (activeController?.sessionToken == best?.sessionToken) return

        try {
            activeController?.unregisterCallback(controllerCallback)
        } catch (_: Exception) {
        }
        activeController = best
        try {
            best?.registerCallback(controllerCallback, mainHandler)
        } catch (_: Exception) {
        }
    }

    private fun loadArtBitmap(meta: MediaMetadata?, ctx: Context?, pkg: String): Bitmap? {
        if (meta != null) {
            meta.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART)?.let { return it }
            meta.getBitmap(MediaMetadata.METADATA_KEY_ART)?.let { return it }
            meta.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON)?.let { return it }

            val uriStr = meta.getString(MediaMetadata.METADATA_KEY_ALBUM_ART_URI)
                ?: meta.getString(MediaMetadata.METADATA_KEY_ART_URI)
                ?: meta.getString(MediaMetadata.METADATA_KEY_DISPLAY_ICON_URI)

            if (!uriStr.isNullOrBlank() && ctx != null && uriStr.startsWith("content://")) {
                try {
                    ctx.contentResolver.openInputStream(Uri.parse(uriStr))?.use { stream ->
                        BitmapFactory.decodeStream(stream)?.let { return it }
                    }
                } catch (_: Exception) {
                }
            }
        }

        // Fallback: grab large icon from the player's active notification (Spotify / YT Music / JioSaavn)
        if (ctx != null && pkg.isNotBlank()) {
            try {
                val notifs = ConnectNotificationListener.instance?.activeNotifications
                val match = notifs?.firstOrNull { it.packageName == pkg }
                val icon = match?.notification?.getLargeIcon()
                val drawable = icon?.loadDrawable(ctx)
                if (drawable != null && drawable.intrinsicWidth > 0 && drawable.intrinsicHeight > 0) {
                    val w = minOf(drawable.intrinsicWidth, ART_MAX_PX)
                    val h = minOf(drawable.intrinsicHeight, ART_MAX_PX)
                    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
                    val canvas = android.graphics.Canvas(bmp)
                    drawable.setBounds(0, 0, w, h)
                    drawable.draw(canvas)
                    return bmp
                }
            } catch (_: Exception) {
            }
        }
        return null
    }

    private fun encodeArtBase64(bitmap: Bitmap): String {
        val w = bitmap.width
        val h = bitmap.height
        val scale = minOf(1f, ART_MAX_PX.toFloat() / maxOf(w, h).toFloat())
        val targetW = (w * scale).toInt().coerceAtLeast(1)
        val targetH = (h * scale).toInt().coerceAtLeast(1)

        val scaled = if (targetW != w || targetH != h) {
            Bitmap.createScaledBitmap(bitmap, targetW, targetH, true)
        } else {
            bitmap
        }

        val out = ByteArrayOutputStream(16 * 1024)
        scaled.compress(Bitmap.CompressFormat.JPEG, ART_JPEG_QUALITY, out)
        if (scaled !== bitmap) {
            scaled.recycle()
        }
        return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    }

    fun pushState(forceArt: Boolean = true) {
        if (!ConnectSocketClient.isConnected) return
        val ctrl = activeController
        val ctx = appContext
        if (ctrl == null) {
            lastArtKey = ""
            lastArtBase64 = ""
            ConnectSocketClient.send("media_state", mapOf("active" to false))
            return
        }
        val meta = ctrl.metadata
        val state = ctrl.playbackState
        val title = meta?.getString(MediaMetadata.METADATA_KEY_TITLE)
            ?: meta?.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
            ?: ""
        val artist = meta?.getString(MediaMetadata.METADATA_KEY_ARTIST)
            ?: meta?.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST)
            ?: meta?.getString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE)
            ?: ""
        val album = meta?.getString(MediaMetadata.METADATA_KEY_ALBUM) ?: ""
        val durationMs = meta?.getLong(MediaMetadata.METADATA_KEY_DURATION) ?: 0L
        val positionMs = (state?.position ?: 0L).coerceAtLeast(0L)
        val isPlaying = state?.state == PlaybackState.STATE_PLAYING

        val pkg = ctrl.packageName.orEmpty()
        val appName = if (ctx != null && pkg.isNotBlank()) {
            try {
                val ai = ctx.packageManager.getApplicationInfo(pkg, 0)
                ctx.packageManager.getApplicationLabel(ai).toString()
            } catch (_: Exception) {
                pkg
            }
        } else {
            pkg
        }

        val artKey = "$pkg|$title|$artist|$album"
        val artChanged = forceArt || artKey != lastArtKey || lastArtBase64.isEmpty()
        if (artChanged) {
            val bmp = loadArtBitmap(meta, ctx, pkg)
            val encoded = if (bmp != null) {
                try {
                    encodeArtBase64(bmp)
                } catch (_: Exception) {
                    ""
                }
            } else {
                ""
            }
            lastArtKey = artKey
            lastArtBase64 = encoded
        }

        val hasContent = title.isNotBlank() || artist.isNotBlank() || isPlaying
        val payload = mutableMapOf<String, Any>(
            "active" to hasContent,
            "title" to title.ifBlank { "Playing media" },
            "artist" to artist,
            "album" to album,
            "appName" to appName,
            "packageName" to pkg,
            "isPlaying" to isPlaying,
            "durationMs" to durationMs,
            "positionMs" to positionMs,
            "updatedAt" to System.currentTimeMillis()
        )
        if (artChanged || forceArt) {
            payload["coverArt"] = lastArtBase64
        }

        ConnectSocketClient.send("media_state", payload)
    }

    fun control(context: Context, action: String, positionMs: Long? = null): Pair<Boolean, String?> {
        if (action == "vol_up" || action == "vol_down") {
            return try {
                val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
                val dir = if (action == "vol_up") AudioManager.ADJUST_RAISE else AudioManager.ADJUST_LOWER
                am.adjustStreamVolume(AudioManager.STREAM_MUSIC, dir, AudioManager.FLAG_SHOW_UI)
                true to null
            } catch (e: Exception) {
                false to (e.message ?: "Volume failed")
            }
        }

        refreshController()
        val ctrl = activeController ?: return false to "No active media player on phone"
        return try {
            when (action) {
                "play_pause" -> {
                    if (ctrl.playbackState?.state == PlaybackState.STATE_PLAYING) {
                        ctrl.transportControls.pause()
                    } else {
                        ctrl.transportControls.play()
                    }
                }
                "play" -> ctrl.transportControls.play()
                "pause" -> ctrl.transportControls.pause()
                "next" -> ctrl.transportControls.skipToNext()
                "prev" -> ctrl.transportControls.skipToPrevious()
                "seek" -> {
                    if (positionMs != null && positionMs >= 0L) {
                        ctrl.transportControls.seekTo(positionMs)
                    }
                }
                else -> return false to "Unknown media action: $action"
            }
            mainHandler.postDelayed({ pushState(forceArt = action == "next" || action == "prev") }, 300L)
            true to null
        } catch (e: Exception) {
            false to (e.message ?: "Media control failed")
        }
    }
}
