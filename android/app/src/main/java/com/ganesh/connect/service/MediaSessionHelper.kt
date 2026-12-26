package com.ganesh.connect.service

import android.content.ComponentName
import android.content.Context
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import com.ganesh.connect.net.ConnectSocketClient

/**
 * Tracks active media sessions (Spotify, YouTube Music, Apple Music, JioSaavn, etc.)
 * using the already-granted NotificationListenerService component — zero extra permissions.
 */
object MediaSessionHelper {
    private val mainHandler = Handler(Looper.getMainLooper())
    private var appContext: Context? = null
    private var sessionManager: MediaSessionManager? = null
    private var activeController: MediaController? = null
    private var registered = false

    private val controllerCallback = object : MediaController.Callback() {
        override fun onMetadataChanged(metadata: MediaMetadata?) {
            pushState()
        }

        override fun onPlaybackStateChanged(state: PlaybackState?) {
            pushState()
        }

        override fun onSessionDestroyed() {
            refreshController()
            pushState()
        }
    }

    private val sessionsListener = MediaSessionManager.OnActiveSessionsChangedListener { controllers ->
        bindBestController(controllers)
        pushState()
    }

    fun start(listenerService: ConnectNotificationListener) {
        val ctx = listenerService.applicationContext
        appContext = ctx
        if (registered) {
            refreshController()
            pushState()
            return
        }
        try {
            val msm = ctx.getSystemService(Context.MEDIA_SESSION_SERVICE) as MediaSessionManager
            sessionManager = msm
            val component = ComponentName(ctx, ConnectNotificationListener::class.java)
            msm.addOnActiveSessionsChangedListener(sessionsListener, component, mainHandler)
            registered = true
            bindBestController(msm.getActiveSessions(component))
            pushState()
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
        // Prefer currently playing session, else first active session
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

    fun pushState() {
        if (!ConnectSocketClient.isConnected) return
        val ctrl = activeController
        val ctx = appContext
        if (ctrl == null) {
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

        val hasContent = title.isNotBlank() || artist.isNotBlank() || isPlaying
        ConnectSocketClient.send(
            "media_state",
            mapOf(
                "active" to hasContent,
                "title" to title.ifBlank { "Playing media" },
                "artist" to artist,
                "album" to album,
                "appName" to appName,
                "packageName" to pkg,
                "isPlaying" to isPlaying,
                "durationMs" to durationMs
            )
        )
    }

    fun control(context: Context, action: String): Pair<Boolean, String?> {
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
                else -> return false to "Unknown media action: $action"
            }
            mainHandler.postDelayed({ pushState() }, 250L)
            true to null
        } catch (e: Exception) {
            false to (e.message ?: "Media control failed")
        }
    }
}
