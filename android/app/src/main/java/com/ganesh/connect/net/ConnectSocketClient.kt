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
        .connectTimeout(3, TimeUnit.SECONDS)
        // Disable aggressive RFC-6455 ping timeout — app-level heartbeat in wsServer.cjs
        // keeps the bridge alive without killing active H.264 video bursts.
        .pingInterval(0, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    private val handler = Handler(Looper.getMainLooper())
    private var reconnectRunnable: Runnable? = null
    private var relayAuthRetryRunnable: Runnable? = null
    @Volatile
    private var webSocket: WebSocket? = null
    @Volatile
    private var socketSeq: Long = 0L
    @Volatile
    private var connectingStartedAt: Long = 0L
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

    const val DEFAULT_PAIR_RELAY_URL = "wss://droidlink-cznf.onrender.com"

    /**
     * Quick 6-digit Pair Code handshake:
     * 1) Tries same Wi-Fi LAN directly (<1s, zero internet needed).
     * 2) Falls back to encrypted temporary room on the DroidLink Relay (works on 5G / any network).
     */
    fun claimByPairCode(
        rawCode: String,
        preferredRelayUrl: String = "",
        onApproved: (config: PairingConfig, viaRelay: Boolean) -> Unit,
        onError: (String) -> Unit
    ) {
        val code = rawCode.filter { it.isDigit() }
        if (code.length != 6) {
            onError("Enter the 6-digit code shown on your Mac")
            return
        }

        Thread {
            // 1) Try local Wi-Fi first
            val macs = try {
                LanDiscovery.discover(900)
            } catch (_: Exception) {
                emptyList()
            }

            if (macs.isNotEmpty()) {
                val lanHandled = java.util.concurrent.atomic.AtomicBoolean(false)
                val latch = java.util.concurrent.CountDownLatch(1)
                var rejectedMsg: String? = null
                val mac = macs.first()
                val req = Request.Builder().url("ws://${mac.host}:${mac.port}").build()
                val lanWs = client.newWebSocket(req, object : WebSocketListener() {
                    override fun onOpen(ws: WebSocket, response: Response) {
                        val payload = mapOf(
                            "code" to code,
                            "deviceId" to deviceId,
                            "deviceName" to displayName(),
                            "deviceModel" to Build.MODEL,
                            "androidVersion" to Build.VERSION.RELEASE
                        )
                        ws.send(Protocol.envelope("pair_code_claim", payload))
                    }

                    override fun onMessage(ws: WebSocket, text: String) {
                        try {
                            val obj = JsonParser.parseString(text).asJsonObject
                            val type = obj.get("type")?.asString ?: return
                            val payload = if (obj.has("payload") && obj.get("payload").isJsonObject) {
                                obj.getAsJsonObject("payload")
                            } else {
                                JsonObject()
                            }
                            if (type == "pair_approved" && lanHandled.compareAndSet(false, true)) {
                                val cfg = parseApprovedConfig(payload, fallbackHost = mac.host, fallbackPort = mac.port, fallbackName = mac.name)
                                try { ws.close(1000, "Paired") } catch (_: Exception) {}
                                latch.countDown()
                                handler.post { onApproved(cfg, false) }
                            } else if (type == "pair_rejected" && lanHandled.compareAndSet(false, true)) {
                                rejectedMsg = payload.get("reason")?.asString ?: "Invalid pair code"
                                try { ws.close(1000, "Rejected") } catch (_: Exception) {}
                                latch.countDown()
                            }
                        } catch (_: Exception) {
                        }
                    }

                    override fun onFailure(ws: WebSocket, t: Throwable, response: Response?) {
                        latch.countDown()
                    }

                    override fun onClosed(ws: WebSocket, code: Int, reason: String) {
                        latch.countDown()
                    }
                })

                latch.await(4, java.util.concurrent.TimeUnit.SECONDS)
                if (lanHandled.get()) {
                    if (rejectedMsg != null) {
                        handler.post { onError(rejectedMsg!!) }
                    }
                    return@Thread
                }
                try { lanWs.cancel() } catch (_: Exception) {}
            }

            // 2) Fallback to encrypted temporary room on the E2EE Relay (mobile data / diff Wi-Fi)
            val relayBase = normalizeRelayUrl(preferredRelayUrl.ifBlank { DEFAULT_PAIR_RELAY_URL })
            if (relayBase.isBlank()) {
                handler.post { onError("Mac not found on same Wi-Fi") }
                return@Thread
            }
            val roomId = RelayCrypto.derivePairCodeRoomId(code)
            val key = RelayCrypto.derivePairCodeKey(code)
            val sep = if (relayBase.contains("?")) "&" else "?"
            val url = "${relayBase}${sep}room=${URLEncoder.encode(roomId, "UTF-8")}&role=phone&device=${URLEncoder.encode("pc-$deviceId", "UTF-8")}"

            val handled = java.util.concurrent.atomic.AtomicBoolean(false)
            val relayLatch = java.util.concurrent.CountDownLatch(1)
            var relayError: String? = null
            val relayWs = client.newWebSocket(Request.Builder().url(url).build(), object : WebSocketListener() {
                override fun onOpen(ws: WebSocket, response: Response) {
                    val plain = Protocol.envelope(
                        "pair_code_claim",
                        mapOf(
                            "code" to code,
                            "deviceId" to deviceId,
                            "deviceName" to displayName(),
                            "deviceModel" to Build.MODEL,
                            "androidVersion" to Build.VERSION.RELEASE
                        )
                    )
                    ws.send(RelayCrypto.encryptJson(key, plain))
                }

                override fun onMessage(ws: WebSocket, text: String) {
                    val decrypted = RelayCrypto.decryptJson(key, text) ?: return
                    try {
                        val obj = JsonParser.parseString(decrypted).asJsonObject
                        val type = obj.get("type")?.asString ?: return
                        val payload = if (obj.has("payload") && obj.get("payload").isJsonObject) {
                            obj.getAsJsonObject("payload")
                        } else {
                            JsonObject()
                        }
                        if (type == "pair_approved" && handled.compareAndSet(false, true)) {
                            val cfg = parseApprovedConfig(payload, fallbackHost = "", fallbackPort = 8765, fallbackName = "Mac Desktop")
                            try { ws.close(1000, "Paired") } catch (_: Exception) {}
                            relayLatch.countDown()
                            handler.post { onApproved(cfg, true) }
                        } else if (type == "pair_rejected" && handled.compareAndSet(false, true)) {
                            relayError = payload.get("reason")?.asString ?: "Invalid or expired pair code"
                            try { ws.close(1000, "Rejected") } catch (_: Exception) {}
                            relayLatch.countDown()
                        }
                    } catch (_: Exception) {
                    }
                }

                override fun onFailure(ws: WebSocket, t: Throwable, response: Response?) {
                    if (handled.compareAndSet(false, true)) {
                        relayError = "Could not reach DroidLink network — check internet"
                    }
                    relayLatch.countDown()
                }
            })

            val got = relayLatch.await(12, java.util.concurrent.TimeUnit.SECONDS)
            try { relayWs.cancel() } catch (_: Exception) {}
            if (!got && !handled.get()) {
                handler.post { onError("No Mac answered code $code — check that DroidLink is open on Mac") }
            } else if (relayError != null) {
                handler.post { onError(relayError!!) }
            }
        }.start()
    }

    private fun parseApprovedConfig(
        payload: JsonObject,
        fallbackHost: String,
        fallbackPort: Int,
        fallbackName: String
    ): PairingConfig {
        val token = payload.get("token")?.asString.orEmpty()
        val port = if (payload.has("port")) payload.get("port").asInt else fallbackPort
        val name = payload.get("name")?.asString ?: fallbackName
        val host = payload.get("host")?.asString?.takeIf { it.isNotBlank() } ?: fallbackHost
        val alts = mutableListOf<String>()
        if (payload.has("altHosts") && payload.get("altHosts").isJsonArray) {
            for (el in payload.getAsJsonArray("altHosts")) {
                val s = el.asString.trim()
                if (s.isNotBlank() && s != host) alts.add(s)
            }
        }
        if (fallbackHost.isNotBlank() && fallbackHost != host && !alts.contains(fallbackHost)) {
            alts.add(0, fallbackHost)
        }
        val relayUrl = payload.get("relayUrl")?.asString.orEmpty().trim().ifBlank { DEFAULT_PAIR_RELAY_URL }
        return PairingConfig(
            host = host.ifBlank { "127.0.0.1" },
            port = port,
            token = token,
            name = name,
            altHosts = alts,
            relayUrl = relayUrl
        )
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

    private fun buildCandidates(cfg: PairingConfig, preferRelay: Boolean = false): List<String> = buildList {
        val relay = normalizeRelayUrl(cfg.relayUrl.orEmpty())
        if (preferRelay && relay.isNotBlank()) add(relay)
        val mainHost = cfg.host.trim()
        if (mainHost.isNotBlank() && !contains(mainHost)) add(mainHost)
        cfg.altHosts.forEach { alt ->
            val trimmed = alt.trim()
            if (trimmed.isNotBlank() && !contains(trimmed)) add(trimmed)
        }
        if (relay.isNotBlank() && !contains(relay)) add(relay)
    }

    fun connect(config: PairingConfig, force: Boolean = false, preferRelay: Boolean = false) {
        val cur = activeConfig
        val sameEndpoint = cur != null &&
            cur.host == config.host &&
            cur.port == config.port &&
            cur.token == config.token &&
            cur.relayUrl == config.relayUrl
        // Avoid tearing down an already healthy OR in-flight connection to the exact same Mac
        if (!force && (isConnected || isConnecting) && sameEndpoint && webSocket != null) {
            if (isConnected) updateStatus(true, statusText)
            return
        }
        cancelReconnect()
        activeConfig = config
        hostCandidates = buildCandidates(config, preferRelay = preferRelay)
        hostIndex = 0
        manualDisconnect = false
        if (hostCandidates.isEmpty()) {
            updateStatus(false, "No Mac address or relay configured")
            return
        }
        openSocket(config, hostCandidates[0])
    }

    private fun openSocket(config: PairingConfig, targetHost: String) {
        cancelReconnect()
        val mySeq = ++socketSeq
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
        connectingStartedAt = System.currentTimeMillis()
        connectedHost = if (isRelay) config.host else targetHost

        val url = if (isRelay) {
            val roomId = RelayCrypto.deriveRoomId(config.token)
            val sep = if (targetHost.contains("?")) "&" else "?"
            "${targetHost}${sep}room=${URLEncoder.encode(roomId, "UTF-8")}&role=phone&device=${URLEncoder.encode(deviceId, "UTF-8")}"
        } else {
            "ws://$targetHost:${config.port}"
        }

        val label = if (isRelay) {
            "Remote Relay"
        } else if (hostCandidates.size > 1) {
            "$targetHost (${hostIndex + 1}/${hostCandidates.size})"
        } else {
            targetHost
        }
        updateStatus(false, "Connecting to $label...")

        val request = Request.Builder().url(url).build()
        val socket = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(ws: WebSocket, response: Response) {
                if (mySeq != socketSeq) return
                sendAuth(ws, config, isRelay)
                if (isRelay) {
                    // Mac may be shut down or still booting when phone joins the Relay room.
                    // Re-send encrypted auth every 5s so reconnect is instant the moment Mac comes online!
                    startRelayAuthRetry(mySeq, ws, config)
                }
            }

            override fun onMessage(ws: WebSocket, text: String) {
                if (mySeq != socketSeq) return
                try {
                    if (isRelay) {
                        // Instant nudge from relay when desktop comes online in this room
                        try {
                            val wrap = JsonParser.parseString(text).asJsonObject
                            if (wrap.get("relay")?.asString == "desktop_online" && !isConnected) {
                                sendAuth(ws, config, true)
                                return
                            }
                        } catch (_: Exception) {
                        }
                    }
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
                            stopRelayAuthRetry()
                            cancelReconnect()
                            val dName = payload.get("desktopName")?.asString?.trim().orEmpty()
                            val finalName = dName.ifBlank { config.name }
                            val via = if (isRelay) " (Remote)" else ""
                            updateStatus(true, "Connected to $finalName$via")
                            if (dName.isNotBlank()) {
                                notifyDesktopNameChanged(dName)
                            }
                        }
                        "auth_error" -> {
                            isConnecting = false
                            manualDisconnect = true
                            stopRelayAuthRetry()
                            cancelReconnect()
                            updateStatus(false, "Auth failed — re-scan QR or re-enter code")
                        }
                        "ping" -> send("pong", emptyMap<String, Any>())
                        else -> onCommand?.invoke(type, payload)
                    }
                } catch (_: Exception) {
                    // Ignore malformed packet
                }
            }

            override fun onClosed(ws: WebSocket, code: Int, reason: String) {
                if (mySeq != socketSeq) {
                    Log.d(TAG, "Ignoring stale onClosed code=$code reason=$reason")
                    return
                }
                isConnecting = false
                stopRelayAuthRetry()
                webSocket = null
                Log.w(TAG, "Socket closed code=$code reason=$reason")
                updateStatus(false, "Disconnected ($reason)")
                if (code != 4002) {
                    scheduleReconnect()
                }
            }

            override fun onFailure(ws: WebSocket, t: Throwable, response: Response?) {
                if (mySeq != socketSeq) {
                    Log.d(TAG, "Ignoring stale onFailure: ${t.message}")
                    return
                }
                isConnecting = false
                stopRelayAuthRetry()
                webSocket = null
                Log.e(TAG, "Socket failure: ${t.message}", t)
                updateStatus(false, "Retrying: ${t.message ?: "network error"}")
                scheduleReconnect()
            }
        })
        webSocket = socket
    }

    private fun sendAuth(ws: WebSocket, config: PairingConfig, isRelay: Boolean) {
        val authPayload = mapOf(
            "token" to config.token,
            "deviceId" to deviceId,
            "deviceName" to displayName(),
            "deviceModel" to Build.MODEL,
            "androidVersion" to Build.VERSION.RELEASE
        )
        val plain = Protocol.envelope("auth", authPayload)
        val k = relayKey
        try {
            ws.send(if (isRelay && k != null) RelayCrypto.encryptJson(k, plain) else plain)
        } catch (_: Exception) {
        }
    }

    private fun startRelayAuthRetry(seq: Long, ws: WebSocket, config: PairingConfig) {
        stopRelayAuthRetry()
        val runnable = object : Runnable {
            override fun run() {
                if (manualDisconnect || isConnected || seq != socketSeq || webSocket !== ws) {
                    return
                }
                sendAuth(ws, config, true)
                handler.postDelayed(this, 5000L)
            }
        }
        relayAuthRetryRunnable = runnable
        handler.postDelayed(runnable, 5000L)
    }

    private fun stopRelayAuthRetry() {
        relayAuthRetryRunnable?.let { handler.removeCallbacks(it) }
        relayAuthRetryRunnable = null
    }

    fun isStuckConnecting(): Boolean =
        isConnecting && !isConnected && (System.currentTimeMillis() - connectingStartedAt > 12_000L)

    private fun cancelReconnect() {
        stopRelayAuthRetry()
        reconnectRunnable?.let { handler.removeCallbacks(it) }
        reconnectRunnable = null
    }

    private fun scheduleReconnect() {
        if (manualDisconnect) return
        val cfg = activeConfig ?: return
        if (hostCandidates.isEmpty()) return
        hostIndex = (hostIndex + 1) % hostCandidates.size
        val nextHost = hostCandidates[hostIndex]
        val nextIsRelay = nextHost.startsWith("ws://", ignoreCase = true) || nextHost.startsWith("wss://", ignoreCase = true)
        // Jump straight to the next candidate fast when failing over from LAN -> Remote Relay
        val delayMs = if (nextIsRelay) 400L else 2000L
        cancelReconnect()
        val runnable = Runnable {
            reconnectRunnable = null
            if (!manualDisconnect && !isConnected && !isConnecting) {
                openSocket(cfg, nextHost)
            }
        }
        reconnectRunnable = runnable
        handler.postDelayed(runnable, delayMs)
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
