package com.ganesh.connect.net

import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.ganesh.connect.data.PairingConfig
import com.ganesh.connect.data.Protocol
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import okio.ByteString.Companion.toByteString
import java.net.InetAddress
import java.net.Socket
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.TimeUnit
import javax.net.SocketFactory

/**
 * Wraps the default SocketFactory with TCP_NODELAY so small touch inputs
 * and H.264 video frames leave immediately without Nagle buffering (~40ms saved).
 */
private class NoDelaySocketFactory : SocketFactory() {
    private val delegate = getDefault()

    private fun configure(s: Socket): Socket = s.apply {
        try {
            tcpNoDelay = true
            sendBufferSize = 512 * 1024
        } catch (_: Exception) {
        }
    }

    override fun createSocket(): Socket = configure(delegate.createSocket())
    override fun createSocket(host: String, port: Int): Socket = configure(delegate.createSocket(host, port))
    override fun createSocket(host: String, port: Int, localHost: InetAddress, localPort: Int): Socket =
        configure(delegate.createSocket(host, port, localHost, localPort))
    override fun createSocket(host: InetAddress, port: Int): Socket = configure(delegate.createSocket(host, port))
    override fun createSocket(address: InetAddress, port: Int, localAddress: InetAddress, localPort: Int): Socket =
        configure(delegate.createSocket(address, port, localAddress, localPort))
}

object ConnectSocketClient {
    private const val TAG = "DroidLinkSocket"
    private val client = OkHttpClient.Builder()
        .socketFactory(NoDelaySocketFactory())
        // Disable aggressive RFC-6455 ping timeout — app-level heartbeat in wsServer.cjs
        // keeps the bridge alive without killing active H.264 video bursts.
        .pingInterval(0, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    private val handler = Handler(Looper.getMainLooper())
    private var webSocket: WebSocket? = null
    private var activeConfig: PairingConfig? = null
    private var manualDisconnect = false
    private var hostCandidates: List<String> = emptyList()
    private var hostIndex = 0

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

    fun requestPair(
        mac: DiscoveredMac,
        onApproved: (PairingConfig) -> Unit,
        onRejected: (String) -> Unit
    ) {
        webSocket?.cancel()
        manualDisconnect = false
        val url = "ws://${mac.host}:${mac.port}"
        updateStatus(false, "Waiting for approval on ${mac.name}...")

        val request = Request.Builder().url(url).build()
        webSocket = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                val pairPayload = mapOf(
                    "deviceName" to "${Build.MANUFACTURER.replaceFirstChar { it.uppercase() }} ${Build.MODEL}",
                    "deviceModel" to Build.MODEL,
                    "androidVersion" to Build.VERSION.RELEASE
                )
                webSocket.send(Protocol.envelope("pair_request", pairPayload))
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
                        "pair_approved" -> {
                            val token = payload.get("token")?.asString.orEmpty()
                            val port = if (payload.has("port")) payload.get("port").asInt else mac.port
                            val name = payload.get("name")?.asString ?: mac.name
                            val host = payload.get("host")?.asString ?: mac.host
                            val alts = mutableListOf<String>()
                            if (payload.has("altHosts") && payload.get("altHosts").isJsonArray) {
                                for (el in payload.getAsJsonArray("altHosts")) {
                                    val s = el.asString.trim()
                                    if (s.isNotBlank() && s != host) alts.add(s)
                                }
                            }
                            if (!alts.contains(mac.host) && mac.host != host) alts.add(0, mac.host)
                            val cfg = PairingConfig(host = host, port = port, token = token, name = name, altHosts = alts)
                            activeConfig = cfg
                            hostCandidates = listOf(cfg.host) + cfg.altHosts
                            hostIndex = 0
                            updateStatus(true, "Connected to $name")
                            handler.post { onApproved(cfg) }
                        }
                        "pair_rejected" -> {
                            manualDisconnect = true
                            val reason = payload.get("reason")?.asString ?: "Declined on Mac"
                            updateStatus(false, reason)
                            handler.post { onRejected(reason) }
                        }
                        "ping" -> send("pong", emptyMap<String, Any>())
                        else -> onCommand?.invoke(type, payload)
                    }
                } catch (_: Exception) {
                }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                if (isConnected) {
                    updateStatus(false, "Disconnected ($reason)")
                    scheduleReconnect()
                }
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                val msg = t.message ?: "Could not reach ${mac.name}"
                updateStatus(false, "Pair failed: $msg")
                handler.post { onRejected(msg) }
            }
        })
    }

    fun connect(config: PairingConfig) {
        // Avoid tearing down an already healthy connection to the exact same Mac
        if (isConnected && activeConfig == config && webSocket != null) {
            updateStatus(true, statusText)
            return
        }
        activeConfig = config
        hostCandidates = buildList {
            add(config.host.trim())
            config.altHosts.forEach { alt ->
                val trimmed = alt.trim()
                if (trimmed.isNotBlank() && !contains(trimmed)) add(trimmed)
            }
        }
        hostIndex = 0
        manualDisconnect = false
        openSocket(config, hostCandidates[0])
    }

    private fun openSocket(config: PairingConfig, targetHost: String) {
        webSocket?.cancel()
        val url = "ws://$targetHost:${config.port}"
        val label = if (hostCandidates.size > 1) "$targetHost (${hostIndex + 1}/${hostCandidates.size})" else targetHost
        updateStatus(false, "Connecting to $label...")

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
                Log.w(TAG, "Socket closed code=$code reason=$reason")
                updateStatus(false, "Disconnected ($reason)")
                scheduleReconnect()
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                Log.e(TAG, "Socket failure: ${t.message}", t)
                updateStatus(false, "Retrying: ${t.message ?: "network error"}")
                scheduleReconnect()
            }
        })
    }

    private fun scheduleReconnect() {
        if (manualDisconnect) return
        val cfg = activeConfig ?: return
        if (hostCandidates.isEmpty()) return
        // Automatically cycle between Wi-Fi and Tailscale IPs when roaming home <-> away
        hostIndex = (hostIndex + 1) % hostCandidates.size
        val nextHost = hostCandidates[hostIndex]
        handler.removeCallbacksAndMessages(null)
        handler.postDelayed({
            if (!manualDisconnect) openSocket(cfg, nextHost)
        }, 3500)
    }

    fun send(type: String, payload: Any) {
        val json = Protocol.envelope(type, payload)
        webSocket?.send(json)
    }

    fun sendBinary(bytes: ByteArray): Boolean {
        val ws = webSocket ?: return false
        return ws.send(bytes.toByteString(0, bytes.size))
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
