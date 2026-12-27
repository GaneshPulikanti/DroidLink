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
import java.net.URLEncoder
import java.security.MessageDigest
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.TimeUnit
import javax.crypto.spec.SecretKeySpec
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
    private var reconnectRunnable: Runnable? = null
    @Volatile
    private var webSocket: WebSocket? = null
    private var activeConfig: PairingConfig? = null
    private var manualDisconnect = false
    @Volatile
    private var isConnecting = false
    private var hostCandidates: List<String> = emptyList()
    private var hostIndex = 0
    @Volatile
    private var usingRelay = false
    @Volatile
    private var relayKey: SecretKeySpec? = null

    @Volatile
    var customDeviceName: String = ""

    private fun displayName(): String =
        customDeviceName.trim().ifBlank {
            "${Build.MANUFACTURER.replaceFirstChar { it.uppercase() }} ${Build.MODEL}"
        }

    val deviceId: String by lazy {
        val seed = "${Build.MANUFACTURER}:${Build.MODEL}:${Build.DEVICE}:${Build.FINGERPRINT}"
        MessageDigest.getInstance("SHA-256")
            .digest(seed.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
            .take(12)
    }

    @Volatile
    var isConnected: Boolean = false
        private set

    @Volatile
    var connectedHost: String = ""
        private set

    @Volatile
    var statusText: String = "Disconnected"
        private set

    fun currentConfig(): PairingConfig? = activeConfig

    private val statusListeners = CopyOnWriteArraySet<(connected: Boolean, text: String) -> Unit>()
    private val desktopNameListeners = CopyOnWriteArraySet<(String) -> Unit>()
    private val macEventListeners = CopyOnWriteArraySet<(type: String, payload: JsonObject) -> Unit>()
    var onCommand: ((type: String, payload: JsonObject) -> Unit)? = null

    fun addMacEventListener(listener: (type: String, payload: JsonObject) -> Unit) {
        macEventListeners.add(listener)
    }

    fun removeMacEventListener(listener: (type: String, payload: JsonObject) -> Unit) {
        macEventListeners.remove(listener)
    }

    fun emitMacEvent(type: String, payload: JsonObject) {
        handler.post {
            macEventListeners.forEach { it(type, payload) }
        }
    }

    fun addDesktopNameListener(listener: (String) -> Unit) {
        desktopNameListeners.add(listener)
    }

    fun removeDesktopNameListener(listener: (String) -> Unit) {
        desktopNameListeners.remove(listener)
    }

    fun notifyDesktopNameChanged(newName: String) {
        val clean = newName.trim()
        if (clean.isBlank()) return
        activeConfig = activeConfig?.copy(name = clean)
        if (isConnected) {
            val via = if (usingRelay) " (E2EE Relay)" else ""
            updateStatus(true, "Connected to $clean$via")
        }
        handler.post {
            desktopNameListeners.forEach { it(clean) }
        }
    }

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
                    "deviceId" to deviceId,
                    "deviceName" to displayName(),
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
                            val relayUrl = payload.get("relayUrl")?.asString.orEmpty().trim()
                            val cfg = PairingConfig(
                                host = host,
                                port = port,
                                token = token,
                                name = name,
                                altHosts = alts,
                                relayUrl = relayUrl
                            )
                            activeConfig = cfg
                            connectedHost = cfg.host
                            usingRelay = false
                            relayKey = null
                            hostCandidates = buildCandidates(cfg)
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

    fun isActiveOrConnecting(): Boolean = isConnected || isConnecting

    fun isUsingRelay(): Boolean = usingRelay

    private fun normalizeRelayUrl(raw: String): String {
        val trimmed = raw.trim().trimEnd('/')
        if (trimmed.isBlank()) return ""
        return when {
            trimmed.startsWith("https://", ignoreCase = true) -> "wss://" + trimmed.substring(8)
            trimmed.startsWith("http://", ignoreCase = true) -> "ws://" + trimmed.substring(7)
            trimmed.startsWith("wss://", ignoreCase = true) || trimmed.startsWith("ws://", ignoreCase = true) -> trimmed
            else -> "wss://$trimmed"
        }
    }

    private fun buildCandidates(cfg: PairingConfig): List<String> = buildList {
        add(cfg.host.trim())
        cfg.altHosts.forEach { alt ->
            val trimmed = alt.trim()
            if (trimmed.isNotBlank() && !contains(trimmed)) add(trimmed)
        }
        val relay = normalizeRelayUrl(cfg.relayUrl.orEmpty())
        if (relay.isNotBlank() && !contains(relay)) add(relay)
    }

    fun connect(config: PairingConfig) {
        val cur = activeConfig
        val sameEndpoint = cur != null &&
            cur.host == config.host &&
            cur.port == config.port &&
            cur.token == config.token &&
            cur.relayUrl == config.relayUrl
        // Avoid tearing down an already healthy OR in-flight connection to the exact same Mac
        if ((isConnected || isConnecting) && sameEndpoint && webSocket != null) {
            if (isConnected) updateStatus(true, statusText)
            return
        }
        cancelReconnect()
        activeConfig = config
        hostCandidates = buildCandidates(config)
        hostIndex = 0
        manualDisconnect = false
        openSocket(config, hostCandidates[0])
    }

    private fun openSocket(config: PairingConfig, targetHost: String) {
        cancelReconnect()
        val prev = webSocket
        webSocket = null
        try {
            prev?.cancel()
        } catch (_: Exception) {
        }

        val isRelay = targetHost.startsWith("ws://", ignoreCase = true) || targetHost.startsWith("wss://", ignoreCase = true)
        usingRelay = isRelay
        relayKey = if (isRelay) RelayCrypto.deriveKey(config.token) else null
        isConnecting = true
        connectedHost = if (isRelay) config.host else targetHost

        val url = if (isRelay) {
            val roomId = RelayCrypto.deriveRoomId(config.token)
            val sep = if (targetHost.contains("?")) "&" else "?"
            "${targetHost}${sep}room=${URLEncoder.encode(roomId, "UTF-8")}&role=phone&device=${URLEncoder.encode(deviceId, "UTF-8")}"
        } else {
            "ws://$targetHost:${config.port}"
        }

        val label = if (isRelay) {
            "E2EE Relay"
        } else if (hostCandidates.size > 1) {
            "$targetHost (${hostIndex + 1}/${hostCandidates.size})"
        } else {
            targetHost
        }
        updateStatus(false, "Connecting to $label...")

        val request = Request.Builder().url(url).build()
        val socket = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(ws: WebSocket, response: Response) {
                if (ws !== webSocket) return
                val authPayload = mapOf(
                    "token" to config.token,
                    "deviceId" to deviceId,
                    "deviceName" to displayName(),
                    "deviceModel" to Build.MODEL,
                    "androidVersion" to Build.VERSION.RELEASE
                )
                val plain = Protocol.envelope("auth", authPayload)
                val k = relayKey
                ws.send(if (isRelay && k != null) RelayCrypto.encryptJson(k, plain) else plain)
            }

            override fun onMessage(ws: WebSocket, text: String) {
                if (ws !== webSocket) return
                try {
                    val k = relayKey
                    val rawJson = if (isRelay && k != null) {
                        RelayCrypto.decryptJson(k, text) ?: return
                    } else {
                        text
                    }
                    val obj = JsonParser.parseString(rawJson).asJsonObject
                    val type = obj.get("type")?.asString ?: return
                    val payload = if (obj.has("payload") && obj.get("payload").isJsonObject) {
                        obj.getAsJsonObject("payload")
                    } else {
                        JsonObject()
                    }

                    when (type) {
                        "auth_ok" -> {
                            isConnecting = false
                            cancelReconnect()
                            val dName = payload.get("desktopName")?.asString?.trim().orEmpty()
                            val finalName = dName.ifBlank { config.name }
                            val via = if (isRelay) " (E2EE Relay)" else ""
                            // ALWAYS mark connected first (previously notifyDesktopNameChanged gated on isConnected!)
                            updateStatus(true, "Connected to $finalName$via")
                            if (dName.isNotBlank()) {
                                notifyDesktopNameChanged(dName)
                            }
                        }
                        "auth_error" -> {
                            isConnecting = false
                            manualDisconnect = true
                            cancelReconnect()
                            updateStatus(false, "Auth failed — re-scan QR code")
                        }
                        "ping" -> send("pong", emptyMap<String, Any>())
                        else -> onCommand?.invoke(type, payload)
                    }
                } catch (_: Exception) {
                    // Ignore malformed packet
                }
            }

            override fun onClosed(ws: WebSocket, code: Int, reason: String) {
                // Ignore callbacks from old/cancelled/replaced sockets!
                if (ws !== webSocket) {
                    Log.d(TAG, "Ignoring stale onClosed code=$code reason=$reason")
                    return
                }
                isConnecting = false
                webSocket = null
                Log.w(TAG, "Socket closed code=$code reason=$reason")
                updateStatus(false, "Disconnected ($reason)")
                if (code != 4002) {
                    scheduleReconnect()
                }
            }

            override fun onFailure(ws: WebSocket, t: Throwable, response: Response?) {
                // Ignore callbacks from old/cancelled/replaced sockets!
                if (ws !== webSocket) {
                    Log.d(TAG, "Ignoring stale onFailure: ${t.message}")
                    return
                }
                isConnecting = false
                webSocket = null
                Log.e(TAG, "Socket failure: ${t.message}", t)
                updateStatus(false, "Retrying: ${t.message ?: "network error"}")
                scheduleReconnect()
            }
        })
        webSocket = socket
    }

    private fun cancelReconnect() {
        reconnectRunnable?.let { handler.removeCallbacks(it) }
        reconnectRunnable = null
    }

    private fun scheduleReconnect() {
        if (manualDisconnect) return
        val cfg = activeConfig ?: return
        if (hostCandidates.isEmpty()) return
        // Automatically cycle between Wi-Fi and Tailscale IPs when roaming home <-> away
        hostIndex = (hostIndex + 1) % hostCandidates.size
        val nextHost = hostCandidates[hostIndex]
        cancelReconnect()
        val runnable = Runnable {
            reconnectRunnable = null
            if (!manualDisconnect && !isConnected && !isConnecting) {
                openSocket(cfg, nextHost)
            }
        }
        reconnectRunnable = runnable
        handler.postDelayed(runnable, 4000)
    }

    fun send(type: String, payload: Any) {
        val json = Protocol.envelope(type, payload)
        val k = relayKey
        if (usingRelay && k != null) {
            webSocket?.send(RelayCrypto.encryptJson(k, json))
        } else {
            webSocket?.send(json)
        }
    }

    fun sendBinary(bytes: ByteArray): Boolean {
        val ws = webSocket ?: return false
        val k = relayKey
        val out = if (usingRelay && k != null) RelayCrypto.encryptBinary(k, bytes) else bytes
        return ws.send(out.toByteString(0, out.size))
    }

    fun queuedBytes(): Long = webSocket?.queueSize() ?: 0L

    fun disconnect() {
        manualDisconnect = true
        isConnecting = false
        cancelReconnect()
        val prev = webSocket
        webSocket = null
        try {
            prev?.close(1000, "User disconnected")
        } catch (_: Exception) {
        }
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
