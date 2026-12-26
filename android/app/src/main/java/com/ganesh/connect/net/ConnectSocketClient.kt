package com.ganesh.connect.net

import android.os.Build
import android.os.Handler
import android.os.Looper
import com.ganesh.connect.data.PairingConfig
import com.ganesh.connect.data.Protocol
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.TimeUnit

object ConnectSocketClient {
    private val client = OkHttpClient.Builder()
        .pingInterval(20, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    private val handler = Handler(Looper.getMainLooper())
    private var webSocket: WebSocket? = null
    private var activeConfig: PairingConfig? = null
    private var manualDisconnect = false

    @Volatile
    var isConnected: Boolean = false
        private set

    @Volatile
    var statusText: String = "Disconnected"
        private set

    private val statusListeners = CopyOnWriteArraySet<(connected: Boolean, text: String) -> Unit>()
    var onCommand: ((type: String, payload: JsonObject) -> Unit)? = null

    fun addStatusListener(listener: (connected: Boolean, text: String) -> Unit) {
        statusListeners.add(listener)
        // Immediately push current live state so UI/service never stays stale
        handler.post { listener(isConnected, statusText) }
    }

    fun removeStatusListener(listener: (connected: Boolean, text: String) -> Unit) {
        statusListeners.remove(listener)
    }

    fun connect(config: PairingConfig) {
        // Avoid tearing down an already healthy connection to the exact same Mac
        if (isConnected && activeConfig == config && webSocket != null) {
            updateStatus(true, statusText)
            return
        }
        activeConfig = config
        manualDisconnect = false
        openSocket(config)
    }

    private fun openSocket(config: PairingConfig) {
        webSocket?.cancel()
        val url = "ws://${config.host}:${config.port}"
        updateStatus(false, "Connecting to ${config.host}...")

        val request = Request.Builder().url(url).build()
        webSocket = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                val authPayload = mapOf(
                    "token" to config.token,
                    "deviceName" to "${Build.MANUFACTURER.replaceFirstChar { it.uppercase() }} ${Build.MODEL}",
                    "deviceModel" to Build.MODEL,
                    "androidVersion" to Build.VERSION.RELEASE
                )
                webSocket.send(Protocol.envelope("auth", authPayload))
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                try {
                    val obj = JsonParser.parseString(text).asJsonObject
                    val type = obj.get("type")?.asString ?: return
                    val payload = if (obj.has("payload") && obj.get("payload").isJsonObject) {
                        obj.getAsJsonObject("payload")
                    } else {
                        JsonObject()
                    }

                    when (type) {
                        "auth_ok" -> updateStatus(true, "Connected to ${payload.get("desktopName")?.asString ?: config.name}")
                        "auth_error" -> {
                            manualDisconnect = true
                            updateStatus(false, "Auth failed — re-scan QR code")
                        }
                        "ping" -> send("pong", emptyMap<String, Any>())
                        else -> onCommand?.invoke(type, payload)
                    }
                } catch (_: Exception) {
                    // Ignore malformed packet
                }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                updateStatus(false, "Disconnected ($reason)")
                scheduleReconnect()
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                updateStatus(false, "Retrying: ${t.message ?: "network error"}")
                scheduleReconnect()
            }
        })
    }

    private fun scheduleReconnect() {
        if (manualDisconnect) return
        val cfg = activeConfig ?: return
        handler.removeCallbacksAndMessages(null)
        handler.postDelayed({
            if (!manualDisconnect) openSocket(cfg)
        }, 4000)
    }

    fun send(type: String, payload: Any) {
        val json = Protocol.envelope(type, payload)
        webSocket?.send(json)
    }

    fun queuedBytes(): Long = webSocket?.queueSize() ?: 0L

    fun disconnect() {
        manualDisconnect = true
        handler.removeCallbacksAndMessages(null)
        webSocket?.close(1000, "User disconnected")
        webSocket = null
        updateStatus(false, "Disconnected")
    }

    private fun updateStatus(connected: Boolean, text: String) {
        isConnected = connected
        statusText = text
        handler.post {
            statusListeners.forEach { listener -> listener(connected, text) }
        }
    }
}
