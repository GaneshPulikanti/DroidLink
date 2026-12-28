package com.ganesh.connect.service

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.telecom.PhoneAccountHandle
import android.telecom.TelecomManager
import android.telephony.PhoneStateListener
import android.telephony.SmsManager
import android.telephony.SubscriptionManager
import android.telephony.TelephonyCallback
import android.telephony.TelephonyManager
import androidx.core.app.NotificationCompat
import com.ganesh.connect.ScreenCaptureRequestActivity
import com.ganesh.connect.data.PairingStore
import com.ganesh.connect.net.ConnectSocketClient
import com.ganesh.connect.net.LanDiscovery
import com.google.gson.JsonObject
import java.util.concurrent.Executors

class ConnectForegroundService : Service() {

    private val handler = Handler(Looper.getMainLooper())
    private val transferPool = Executors.newFixedThreadPool(3)
    private var batteryTicker: Runnable? = null
    private var discoveryTicker: Runnable? = null
    private var discoveryRunning = false
    private var telephonyManager: TelephonyManager? = null
    private var callCallback: TelephonyCallback? = null
    private var phoneStateReceiver: BroadcastReceiver? = null
    private val statusListener: (Boolean, String) -> Unit = { _, text ->
        val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(101, buildNotification(text))
    }

    override fun onCreate() {
        super.onCreate()
        createChannel()
        startForeground(101, buildNotification("Starting DroidLink bridge..."))

        ConnectSocketClient.onCommand = { type, payload ->
            handleDesktopCommand(type, payload)
        }

        ConnectSocketClient.addStatusListener(statusListener)

        registerCallStateObserver()
        startBatterySync()
        startAutoLanReconnectLoop()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == FindMyPhoneHelper.ACTION_STOP_RING) {
            FindMyPhoneHelper.stopRinging(this)
            return START_STICKY
        }
        val store = PairingStore(this)
        ConnectSocketClient.customDeviceName = store.loadDeviceName()
        val config = store.load()
        if (config != null) {
            ConnectSocketClient.connect(config)
        }
        return START_STICKY
    }

    private fun handleDesktopCommand(type: String, payload: JsonObject) {
        when (type) {
            "request_sync" -> sendFullSync()
            "desktop_name" -> {
                val name = payload.get("name")?.asString?.trim().orEmpty()
                if (name.isNotBlank()) {
                    val store = PairingStore(this)
                    store.load()?.let { store.save(it.copy(name = name)) }
                    ConnectSocketClient.notifyDesktopNameChanged(name)
                }
            }
            "set_device_name" -> {
                val name = payload.get("name")?.asString?.trim().orEmpty()
                PairingStore(this).saveDeviceName(name)
                ConnectSocketClient.customDeviceName = name
            }
            "mac_files_list", "mac_status", "mac_file_error", "mac_image_preview", "mac_video_preview" -> {
                ConnectSocketClient.emitMacEvent(type, payload)
            }
            "mac_clipboard" -> {
                val text = payload.get("text")?.asString.orEmpty()
                handler.post {
                    if (text.isNotEmpty()) {
                        try {
                            val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                            cm.setPrimaryClip(ClipData.newPlainText("Mac Clipboard", text))
                        } catch (_: Exception) {}
                    }
                    ConnectSocketClient.emitMacEvent(type, payload)
                }
            }
            "mac_file_chunk" -> {
                val transferId = payload.get("transferId")?.asString ?: return
                val name = payload.get("name")?.asString ?: "mac_file"
                val mime = payload.get("mimeType")?.asString ?: "application/octet-stream"
                val size = if (payload.has("size")) payload.get("size").asLong else 0L
                val index = if (payload.has("index")) payload.get("index").asInt else 0
                val data = payload.get("data")?.asString.orEmpty()
                val done = payload.get("done")?.asBoolean ?: false
                transferPool.submit {
                    MacFileReceiver.handleChunk(this, transferId, name, mime, size, index, data, done) { fName, rec, tot, isDone, err ->
                        val obj = JsonObject().apply {
                            addProperty("name", fName)
                            addProperty("received", rec)
                            addProperty("total", tot)
                            addProperty("done", isDone)
                            if (err != null) addProperty("error", err)
                        }
                        ConnectSocketClient.emitMacEvent("mac_file_progress", obj)
                    }
                }
            }
            "send_sms" -> sendSms(
                requestId = payload.get("requestId")?.asString ?: "",
                address = payload.get("address")?.asString ?: "",
                body = payload.get("body")?.asString ?: "",
                simSlot = if (payload.has("simSlot") && !payload.get("simSlot").isJsonNull) payload.get("simSlot").asInt else null,
                subscriptionId = if (payload.has("subscriptionId") && !payload.get("subscriptionId").isJsonNull) payload.get("subscriptionId").asInt else null
            )
            "place_call" -> placeSimCall(
                number = payload.get("number")?.asString ?: "",
                simSlot = if (payload.has("simSlot") && !payload.get("simSlot").isJsonNull) payload.get("simSlot").asInt else null,
                subscriptionId = if (payload.has("subscriptionId") && !payload.get("subscriptionId").isJsonNull) payload.get("subscriptionId").asInt else null
            )
            "call_action" -> handleCallAction(payload.get("action")?.asString ?: "")
            "call_audio" -> setCallAudioRoute(payload.get("route")?.asString ?: "")
            "dismiss_notification" -> {
                val key = payload.get("key")?.asString ?: return
                ConnectNotificationListener.instance?.dismissRemote(key)
            }
            "reply_notification" -> {
                val key = payload.get("key")?.asString ?: return
                val text = payload.get("text")?.asString?.trim().orEmpty()
                if (text.isEmpty()) return
                val listener = ConnectNotificationListener.instance
                if (listener == null) {
                    ConnectSocketClient.send(
                        "action_ack",
                        mapOf("action" to "reply_notification", "success" to false, "error" to "Notification access unavailable")
                    )
                    return
                }
                val (ok, err) = listener.replyToNotification(key, text)
                ConnectSocketClient.send(
                    "action_ack",
                    mapOf("action" to "reply_notification", "success" to ok, "error" to err)
                )
            }
            "start_screen_share" -> requestScreenShareFromMac()
            "stop_screen_share" -> ScreenMirrorService.pause(this)
            "request_keyframe" -> ScreenMirrorService.requestKeyframe(this)
            "screen_audio" -> {
                ScreenMirrorService.audioEnabled = payload.get("enabled")?.asBoolean ?: true
            }
            "disable_touch_control" -> {
                val ok = RemoteControlAccessibilityService.pauseForBanking()
                ConnectSocketClient.send(
                    "screen_status",
                    mapOf(
                        "active" to ScreenMirrorService.isRunning,
                        "touchEnabled" to false,
                        "reason" to "paused_for_banking"
                    )
                )
                ConnectSocketClient.send(
                    "action_ack",
                    mapOf(
                        "action" to "disable_touch_control",
                        "success" to true,
                        "message" to if (ok) "Touch Control turned OFF — safe for banking apps!" else "Touch Control is already OFF"
                    )
                )
            }
            "screen_input" -> handleScreenInput(payload)
            "ring_phone" -> FindMyPhoneHelper.startRinging(this)
            "stop_ring" -> FindMyPhoneHelper.stopRinging(this)
            "media_control" -> {
                val action = payload.get("action")?.asString ?: return
                val positionMs = if (payload.has("positionMs") && !payload.get("positionMs").isJsonNull) {
                    payload.get("positionMs").asLong
                } else {
                    null
                }
                val (ok, err) = MediaSessionHelper.control(this, action, positionMs)
                if (!ok) {
                    ConnectSocketClient.send(
                        "action_ack",
                        mapOf("action" to "media_control", "success" to false, "error" to (err ?: "Failed"))
                    )
                }
            }
            "clipboard_set" -> {
                val text = payload.get("text")?.asString ?: return
                handler.post {
                    try {
                        val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                        cm.setPrimaryClip(ClipData.newPlainText("DroidLink", text))
                        ConnectSocketClient.send(
                            "action_ack",
                            mapOf("action" to "clipboard_set", "success" to true)
                        )
                    } catch (e: Exception) {
                        ConnectSocketClient.send(
                            "action_ack",
                            mapOf("action" to "clipboard_set", "success" to false, "error" to (e.message ?: "Failed"))
                        )
                    }
                }
            }
            "clipboard_get" -> {
                handler.post {
                    try {
                        val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                        val clip = cm.primaryClip
                        val text = if (clip != null && clip.itemCount > 0) {
                            clip.getItemAt(0).coerceToText(this)?.toString().orEmpty()
                        } else {
                            ""
                        }
                        ConnectSocketClient.send("clipboard_data", mapOf("text" to text))
                    } catch (e: Exception) {
                        ConnectSocketClient.send(
                            "action_ack",
                            mapOf("action" to "clipboard_get", "success" to false, "error" to (e.message ?: "Blocked in background"))
                        )
                    }
                }
            }
            "photos_list_req" -> {
                val limit = if (payload.has("limit")) payload.get("limit").asInt.coerceIn(1, 48) else 24
                val offset = if (payload.has("offset")) payload.get("offset").asInt.coerceAtLeast(0) else 0
                Thread {
                    val res = MediaAndFileHelper.listRecentPhotos(this, limit = limit, offset = offset)
                    ConnectSocketClient.send("photos_list", res)
                }.start()
            }
            "videos_list_req" -> {
                val limit = if (payload.has("limit")) payload.get("limit").asInt.coerceIn(1, 48) else 24
                val offset = if (payload.has("offset")) payload.get("offset").asInt.coerceAtLeast(0) else 0
                Thread {
                    val res = MediaAndFileHelper.listRecentVideos(this, limit = limit, offset = offset)
                    ConnectSocketClient.send("videos_list", res)
                }.start()
            }
            "photo_full_req" -> {
                val id = payload.get("id")?.asString ?: return
                Thread {
                    val full = MediaAndFileHelper.readFullPhoto(this, id)
                    if (full != null) {
                        ConnectSocketClient.send("photo_full", full)
                    } else {
                        ConnectSocketClient.send(
                            "action_ack",
                            mapOf("action" to "photo_full", "success" to false, "error" to "Could not read photo")
                        )
                    }
                }.start()
            }
            "file_send" -> {
                val name = payload.get("name")?.asString ?: "file"
                val mimeType = payload.get("mimeType")?.asString ?: "application/octet-stream"
                val data = payload.get("data")?.asString ?: return
                transferPool.submit {
                    val (ok, msg) = MediaAndFileHelper.saveIncomingFile(this, name, mimeType, data)
                    ConnectSocketClient.send(
                        "action_ack",
                        mapOf("action" to "file_send", "success" to ok, "message" to msg, "error" to if (ok) null else msg)
                    )
                }
            }
            "file_offer" -> {
                val transferId = payload.get("transferId")?.asString ?: return
                val name = payload.get("name")?.asString ?: "file"
                val mimeType = payload.get("mimeType")?.asString ?: "application/octet-stream"
                val size = if (payload.has("size")) payload.get("size").asLong else 0L
                val filePort = if (payload.has("port")) payload.get("port").asInt else 8767
                val saved = PairingStore(this).load()
                val host = ConnectSocketClient.connectedHost.ifBlank { saved?.host.orEmpty() }
                val token = ConnectSocketClient.currentConfig()?.token ?: saved?.token.orEmpty()
                if (host.isBlank() || token.isBlank()) return

                transferPool.submit {
                    val (ok, msg) = MediaAndFileHelper.downloadOfferedFile(
                        context = this,
                        host = host,
                        port = filePort,
                        token = token,
                        transferId = transferId,
                        rawName = name,
                        mimeType = mimeType,
                        expectedSize = size
                    ) { transferred, total, done, err ->
                        ConnectSocketClient.send(
                            "file_progress",
                            buildMap {
                                put("transferId", transferId)
                                put("name", name)
                                put("direction", "to_phone")
                                put("transferred", transferred)
                                put("total", total)
                                put("done", done)
                                if (err != null) put("error", err)
                            }
                        )
                    }
                    ConnectSocketClient.send(
                        "action_ack",
                        mapOf(
                            "action" to "file_send",
                            "success" to ok,
                            "message" to if (ok) msg else null,
                            "error" to if (ok) null else msg
                        )
                    )
                }
            }
            "photo_stream_req" -> {
                val id = payload.get("id")?.asString ?: return
                val filePort = if (payload.has("port")) payload.get("port").asInt else 8767
                val saved = PairingStore(this).load()
                val host = ConnectSocketClient.connectedHost.ifBlank { saved?.host.orEmpty() }
                val token = ConnectSocketClient.currentConfig()?.token ?: saved?.token.orEmpty()
                if (host.isBlank() || token.isBlank()) return

                transferPool.submit {
                    val (ok, msg) = MediaAndFileHelper.uploadPhotoToMac(
                        context = this,
                        host = host,
                        port = filePort,
                        token = token,
                        idStr = id
                    ) { transferId, name, transferred, total, done, err ->
                        ConnectSocketClient.send(
                            "file_progress",
                            buildMap {
                                put("transferId", transferId)
                                put("name", name)
                                put("direction", "to_mac")
                                put("transferred", transferred)
                                put("total", total)
                                put("done", done)
                                if (err != null) put("error", err)
                            }
                        )
                    }
                    ConnectSocketClient.send(
                        "action_ack",
                        mapOf(
                            "action" to "photo_stream",
                            "success" to ok,
                            "message" to if (ok) "Saved to Downloads/DroidLink/$msg" else null,
                            "error" to if (ok) null else msg
                        )
                    )
                }
            }
            "files_list_req" -> {
                val category = payload.get("category")?.asString ?: "storage"
                val relPath = payload.get("path")?.asString.orEmpty()
                Thread {
                    val res = MediaAndFileHelper.listPhoneFiles(this, category = category, relativePath = relPath)
                    ConnectSocketClient.send("files_list", res)
                }.start()
            }
            "file_pull_req" -> {
                val source = payload.get("source")?.asString ?: "storage"
                val relPath = payload.get("path")?.asString.orEmpty()
                val id = payload.get("id")?.asString.orEmpty()
                val filePort = if (payload.has("port")) payload.get("port").asInt else 8767
                val saved = PairingStore(this).load()
                val host = ConnectSocketClient.connectedHost.ifBlank { saved?.host.orEmpty() }
                val token = ConnectSocketClient.currentConfig()?.token ?: saved?.token.orEmpty()
                if (host.isBlank() || token.isBlank()) return

                transferPool.submit {
                    val progressCb: (String, String, Long, Long, Boolean, String?) -> Unit =
                        { transferId, name, transferred, total, done, err ->
                            ConnectSocketClient.send(
                                "file_progress",
                                buildMap {
                                    put("transferId", transferId)
                                    put("name", name)
                                    put("direction", "to_mac")
                                    put("transferred", transferred)
                                    put("total", total)
                                    put("done", done)
                                    if (err != null) put("error", err)
                                }
                            )
                        }
                    val (ok, msg) = if (source == "storage" && relPath.isNotBlank()) {
                        MediaAndFileHelper.uploadStorageFileToMac(host, filePort, token, relPath, null, progressCb)
                    } else {
                        MediaAndFileHelper.uploadMediaItemToMac(this, host, filePort, token, source, id, progressCb)
                    }
                    ConnectSocketClient.send(
                        "action_ack",
                        mapOf(
                            "action" to "file_pull",
                            "success" to ok,
                            "message" to if (ok) "Saved to Downloads/DroidLink/$msg" else null,
                            "error" to if (ok) null else msg
                        )
                    )
                }
            }
            "video_preview_req" -> {
                val streamId = payload.get("streamId")?.asString ?: return
                val source = payload.get("source")?.asString ?: "storage"
                val relPath = payload.get("path")?.asString.orEmpty()
                val id = payload.get("id")?.asString.orEmpty()
                val filePort = if (payload.has("port")) payload.get("port").asInt else 8767
                val saved = PairingStore(this).load()
                val host = ConnectSocketClient.connectedHost.ifBlank { saved?.host.orEmpty() }
                val token = ConnectSocketClient.currentConfig()?.token ?: saved?.token.orEmpty()
                if (host.isBlank() || token.isBlank()) return

                transferPool.submit {
                    val progressCb: (String, String, Long, Long, Boolean, String?) -> Unit =
                        { _, name, transferred, total, done, err ->
                            ConnectSocketClient.send(
                                "file_progress",
                                buildMap {
                                    put("transferId", streamId)
                                    put("kind", "preview")
                                    put("name", name)
                                    put("direction", "to_mac")
                                    put("transferred", transferred)
                                    put("total", total)
                                    put("done", done)
                                    if (err != null) put("error", err)
                                }
                            )
                        }
                    if (source == "storage" && relPath.isNotBlank()) {
                        MediaAndFileHelper.uploadStorageFileToMac(host, filePort, token, relPath, streamId, progressCb)
                    } else {
                        MediaAndFileHelper.uploadMediaItemPreviewToMac(this, host, filePort, token, source, id, streamId, progressCb)
                    }
                }
            }
            "location_req" -> {
                LocationHelper.fetchPhoneLocation(this) { locMap ->
                    ConnectSocketClient.send("phone_location", locMap)
                }
            }
            "mac_location" -> {
                val lat = if (payload.has("lat")) payload.get("lat").asDouble else return
                val lng = if (payload.has("lng")) payload.get("lng").asDouble else return
                val acc = if (payload.has("accuracy")) payload.get("accuracy").asFloat else 0f
                val prov = payload.get("provider")?.asString ?: "mac"
                val ts = if (payload.has("timestamp")) payload.get("timestamp").asLong else System.currentTimeMillis()
                val label = payload.get("label")?.asString ?: "Mac"
                LocationHelper.saveMacLocation(
                    this,
                    DeviceCoords(lat = lat, lng = lng, accuracy = acc, provider = prov, timestamp = ts, label = label)
                )
            }
        }
    }

    private fun requestScreenShareFromMac() {
        // Reuse already-approved MediaProjection session instantaneously with ZERO phone prompt!
        if (ScreenMirrorService.isSessionAlive) {
            ScreenMirrorService.resume(this)
            return
        }
        val promptIntent = ScreenCaptureRequestActivity.createIntent(this)
        // Post a high-priority tap notification so it always works even when background launches are blocked
        val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
            "droidlink_screen_prompt",
            "DroidLink Screen Share Request",
            NotificationManager.IMPORTANCE_HIGH
        )
        nm.createNotificationChannel(channel)
        val pi = PendingIntent.getActivity(
            this,
            203,
            promptIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notif = NotificationCompat.Builder(this, "droidlink_screen_prompt")
            .setContentTitle("DroidLink — Screen Share Requested")
            .setContentText("Tap to share your phone screen with your Mac (no Developer Options needed)")
            .setSmallIcon(android.R.drawable.ic_menu_view)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()
        nm.notify(203, notif)
        try {
            startActivity(promptIntent)
        } catch (_: Exception) {
            // User can tap the notification posted above
        }
    }

    private fun handleScreenInput(payload: JsonObject) {
        val svc = RemoteControlAccessibilityService.instance
        if (svc == null) {
            ConnectSocketClient.send(
                "screen_status",
                mapOf(
                    "active" to ScreenMirrorService.isRunning,
                    "touchEnabled" to false,
                    "reason" to "accessibility_disabled"
                )
            )
            ConnectSocketClient.send(
                "action_ack",
                mapOf("action" to "screen_input", "success" to false, "error" to "Enable Remote Touch Control on phone")
            )
            return
        }
        val action = payload.get("action")?.asString ?: return
        val ack: (Boolean, String?) -> Unit = { ok, err ->
            if (!ok) {
                ConnectSocketClient.send(
                    "action_ack",
                    mapOf("action" to "screen_$action", "success" to false, "error" to (err ?: "Failed"))
                )
            }
        }
        when (action) {
            "tap" -> {
                val x = payload.get("x")?.asFloat ?: return
                val y = payload.get("y")?.asFloat ?: return
                val dur = if (payload.has("durationMs")) payload.get("durationMs").asLong else 55L
                svc.performTap(x, y, dur, ack)
            }
            "swipe" -> {
                val x1 = payload.get("x1")?.asFloat ?: return
                val y1 = payload.get("y1")?.asFloat ?: return
                val x2 = payload.get("x2")?.asFloat ?: return
                val y2 = payload.get("y2")?.asFloat ?: return
                val dur = if (payload.has("durationMs")) payload.get("durationMs").asLong else 260L
                svc.performSwipe(x1, y1, x2, y2, dur, ack)
            }
            "back", "home", "recents" -> svc.performNavAction(action, ack)
        }
    }

    private fun sendFullSync() {
        Thread {
            val status = PhoneDataHelper.getBatteryStatus(this)
            ConnectSocketClient.send("device_status", status)
            ConnectSocketClient.send("sim_list", mapOf("sims" to PhoneDataHelper.getActiveSims(this)))
            ConnectSocketClient.send("sms_list", mapOf("messages" to PhoneDataHelper.readRecentSms(this)))
            ConnectSocketClient.send("call_log", mapOf("calls" to PhoneDataHelper.readRecentCalls(this)))
            ConnectSocketClient.send("contacts_list", mapOf("contacts" to PhoneDataHelper.readContacts(this)))
            ConnectSocketClient.send(
                "screen_status",
                mapOf(
                    "active" to ScreenMirrorService.isRunning,
                    "touchEnabled" to RemoteControlAccessibilityService.isEnabled(this),
                    "reason" to "sync"
                )
            )
            ConnectSocketClient.send("find_phone_state", mapOf("ringing" to FindMyPhoneHelper.isRinging))
            if (LocationHelper.hasForegroundLocation(this)) {
                LocationHelper.fetchPhoneLocation(this) { locMap ->
                    ConnectSocketClient.send("phone_location", locMap)
                }
            }
            ConnectNotificationListener.instance?.let { MediaSessionHelper.start(it) }
            MediaSessionHelper.pushState()
            ConnectNotificationListener.instance?.pushActiveNotifications()
        }.start()
    }

    @Suppress("MissingPermission", "DEPRECATION")
    private fun resolveSubscriptionId(simSlot: Int?, subscriptionId: Int?): Int? {
        if (subscriptionId != null && subscriptionId > 0) return subscriptionId
        if (simSlot == null) return null
        return try {
            val sm = getSystemService(SubscriptionManager::class.java) ?: return null
            sm.activeSubscriptionInfoList?.firstOrNull { it.simSlotIndex == simSlot }?.subscriptionId
        } catch (_: Exception) {
            null
        }
    }

    private fun sendSms(
        requestId: String,
        address: String,
        body: String,
        simSlot: Int? = null,
        subscriptionId: Int? = null
    ) {
        try {
            val subId = resolveSubscriptionId(simSlot, subscriptionId)
            val smsManager = when {
                subId != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> {
                    getSystemService(SmsManager::class.java).createForSubscriptionId(subId)
                }
                subId != null -> {
                    @Suppress("DEPRECATION")
                    SmsManager.getSmsManagerForSubscriptionId(subId)
                }
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> {
                    getSystemService(SmsManager::class.java)
                }
                else -> {
                    @Suppress("DEPRECATION")
                    SmsManager.getDefault()
                }
            }
            val parts = smsManager.divideMessage(body)
            smsManager.sendMultipartTextMessage(address, null, parts, null, null)
            ConnectSocketClient.send(
                "sms_sent_ack",
                mapOf(
                    "requestId" to requestId,
                    "success" to true,
                    "simSlot" to (simSlot ?: -1)
                )
            )
        } catch (e: Exception) {
            ConnectSocketClient.send(
                "sms_sent_ack",
                mapOf("requestId" to requestId, "success" to false, "error" to (e.message ?: "Failed"))
            )
        }
    }

    @Suppress("MissingPermission")
    private fun findPhoneAccountForSim(tm: TelecomManager, simSlot: Int?, subscriptionId: Int?): PhoneAccountHandle? {
        if (simSlot == null && subscriptionId == null) return null
        val handles = try { tm.callCapablePhoneAccounts } catch (_: Exception) { return null }
        if (handles.isEmpty()) return null

        // 1. Direct match via subscriptionId or ICCID embedded in PhoneAccountHandle.id
        if (subscriptionId != null) {
            val subIdStr = subscriptionId.toString()
            val bySubId = handles.firstOrNull { it.id == subIdStr || it.id.contains(subIdStr) }
            if (bySubId != null) return bySubId

            // Match using SubscriptionInfo.iccId (common on Oppo ColorOS / Qualcomm / MediaTek)
            val iccId = try {
                val sm = getSystemService(SubscriptionManager::class.java)
                sm?.activeSubscriptionInfoList?.firstOrNull { it.subscriptionId == subscriptionId }?.iccId
            } catch (_: Exception) { null }
            if (!iccId.isNullOrBlank()) {
                val byIcc = handles.firstOrNull { it.id.equals(iccId, ignoreCase = true) || it.id.contains(iccId, ignoreCase = true) }
                if (byIcc != null) return byIcc
            }
        }

        // 2. Fallback: match by slot index ordering
        if (simSlot != null && simSlot in handles.indices) {
            return handles[simSlot]
        }
        return null
    }

    @Suppress("MissingPermission")
    private fun placeSimCall(number: String, simSlot: Int? = null, subscriptionId: Int? = null) {
        if (number.isBlank()) return
        val uri = Uri.parse("tel:${Uri.encode(number)}")
        lastCallerNumber = number
        lastCallerName = PhoneDataHelper.lookupContactName(this, number)
        try {
            // TelecomManager.placeCall works directly from a background Service on Android 10+ / ColorOS
            // and honors EXTRA_PHONE_ACCOUNT_HANDLE for Dual-SIM selection.
            val tm = getSystemService(TELECOM_SERVICE) as TelecomManager
            val extras = Bundle()
            val handle = findPhoneAccountForSim(tm, simSlot, subscriptionId)
            if (handle != null) {
                extras.putParcelable(TelecomManager.EXTRA_PHONE_ACCOUNT_HANDLE, handle)
            }
            tm.placeCall(uri, extras)
            currentCallState = "offhook"
            ConnectSocketClient.send(
                "call_state",
                mapOf(
                    "state" to "offhook",
                    "number" to number,
                    "contactName" to (lastCallerName ?: "")
                )
            )
            ConnectSocketClient.send("action_ack", mapOf("action" to "place_call", "success" to true))
        } catch (e: Exception) {
            try {
                val callIntent = Intent(Intent.ACTION_CALL, uri).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    if (simSlot != null) {
                        putExtra("com.android.phone.extra.slot", simSlot)
                        putExtra("simSlot", simSlot)
                    }
                }
                startActivity(callIntent)
                ConnectSocketClient.send("action_ack", mapOf("action" to "place_call", "success" to true))
            } catch (err: Exception) {
                ConnectSocketClient.send(
                    "action_ack",
                    mapOf("action" to "place_call", "success" to false, "error" to (err.message ?: e.message ?: "Call permission missing"))
                )
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun setCallAudioRoute(route: String) {
        try {
            // On Android 12/13+, Google Dialer (not our app) owns MODE_IN_CALL.
            // Firing Dialer's own CATEGORY_CALL notification action executes inside Dialer's UID
            // and switches the real Telecom audio route (Speaker / Mute / Bluetooth).
            val listener = ConnectNotificationListener.instance
            if (listener != null) {
                val (ok, err) = listener.triggerCallAudioAction(route)
                if (ok) {
                    when (route) {
                        "mute" -> ConnectSocketClient.send("call_audio_state", mapOf("muted" to true))
                        "unmute" -> ConnectSocketClient.send("call_audio_state", mapOf("muted" to false))
                        else -> ConnectSocketClient.send("call_audio_state", mapOf("route" to route))
                    }
                    ConnectSocketClient.send("action_ack", mapOf("action" to "call_audio", "success" to true))
                    return
                }
                // Surface the exact Dialer buttons available for honest debugging/feedback
                if (route == "mute" || route == "unmute") {
                    val am = getSystemService(AUDIO_SERVICE) as AudioManager
                    am.isMicrophoneMute = (route == "mute")
                    ConnectSocketClient.send("call_audio_state", mapOf("muted" to (route == "mute")))
                    ConnectSocketClient.send("action_ack", mapOf("action" to "call_audio", "success" to true))
                    return
                }
                ConnectSocketClient.send(
                    "action_ack",
                    mapOf("action" to "call_audio", "success" to false, "error" to (err ?: "Android 13 restricts call audio routing to Google Dialer"))
                )
                return
            }

            ConnectSocketClient.send(
                "action_ack",
                mapOf("action" to "call_audio", "success" to false, "error" to "Notification Access is required to trigger Dialer audio controls")
            )
        } catch (e: Exception) {
            ConnectSocketClient.send(
                "action_ack",
                mapOf("action" to "call_audio", "success" to false, "error" to (e.message ?: "Audio route change failed"))
            )
        }
    }

    @Suppress("MissingPermission")
    private fun handleCallAction(action: String) {
        try {
            val tm = getSystemService(TELECOM_SERVICE) as TelecomManager
            when (action) {
                "answer" -> tm.acceptRingingCall()
                "reject", "hangup" -> {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        tm.endCall()
                    }
                }
            }
            ConnectSocketClient.send("action_ack", mapOf("action" to action, "success" to true))
        } catch (e: Exception) {
            ConnectSocketClient.send(
                "action_ack",
                mapOf("action" to action, "success" to false, "error" to (e.message ?: "Call action failed"))
            )
        }
    }

    @Suppress("DEPRECATION")
    private fun registerCallStateObserver() {
        telephonyManager = getSystemService(TELEPHONY_SERVICE) as TelephonyManager
        try {
            // BroadcastReceiver still receives EXTRA_INCOMING_NUMBER when READ_CALL_LOG is granted
            val receiver = object : BroadcastReceiver() {
                override fun onReceive(context: Context, intent: Intent) {
                    if (intent.action != TelephonyManager.ACTION_PHONE_STATE_CHANGED) return
                    val stateStr = intent.getStringExtra(TelephonyManager.EXTRA_STATE)
                    val incoming = intent.getStringExtra(TelephonyManager.EXTRA_INCOMING_NUMBER)
                    if (!incoming.isNullOrBlank()) {
                        lastCallerNumber = incoming
                        lastCallerName = PhoneDataHelper.lookupContactName(context, incoming) ?: lastCallerName
                    }
                    val stateInt = when (stateStr) {
                        TelephonyManager.EXTRA_STATE_RINGING -> TelephonyManager.CALL_STATE_RINGING
                        TelephonyManager.EXTRA_STATE_OFFHOOK -> TelephonyManager.CALL_STATE_OFFHOOK
                        else -> TelephonyManager.CALL_STATE_IDLE
                    }
                    emitCallState(stateInt, lastCallerNumber)
                }
            }
            phoneStateReceiver = receiver
            registerReceiver(receiver, IntentFilter(TelephonyManager.ACTION_PHONE_STATE_CHANGED))
        } catch (_: SecurityException) {
            // READ_PHONE_STATE not granted yet
        }

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val cb = object : TelephonyCallback(), TelephonyCallback.CallStateListener {
                    override fun onCallStateChanged(state: Int) {
                        emitCallState(state, lastCallerNumber)
                    }
                }
                callCallback = cb
                telephonyManager?.registerTelephonyCallback(mainExecutor, cb)
            }
        } catch (_: SecurityException) {
            // READ_PHONE_STATE not granted yet
        }
    }

    private fun emitCallState(state: Int, number: String?) {
        val stateName = when (state) {
            TelephonyManager.CALL_STATE_RINGING -> "ringing"
            TelephonyManager.CALL_STATE_OFFHOOK -> "offhook"
            else -> {
                lastCallerNumber = null
                lastCallerName = null
                try {
                    val am = getSystemService(AUDIO_SERVICE) as AudioManager
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        am.clearCommunicationDevice()
                    }
                } catch (_: Exception) {}
                "idle"
            }
        }
        currentCallState = stateName
        val num = number?.takeIf { it.isNotBlank() }.orEmpty()
        val contact = if (num.isNotBlank()) {
            PhoneDataHelper.lookupContactName(this, num) ?: lastCallerName.orEmpty()
        } else {
            lastCallerName.orEmpty()
        }
        if (stateName == "ringing" && contact.isNotBlank()) {
            lastCallerName = contact
        }
        ConnectSocketClient.send(
            "call_state",
            mapOf(
                "state" to stateName,
                "number" to num,
                "contactName" to contact
            )
        )
    }

    private fun startBatterySync() {
        val runnable = object : Runnable {
            override fun run() {
                if (ConnectSocketClient.isConnected) {
                    ConnectSocketClient.send("device_status", PhoneDataHelper.getBatteryStatus(this@ConnectForegroundService))
                }
                handler.postDelayed(this, 60_000)
            }
        }
        batteryTicker = runnable
        handler.postDelayed(runnable, 5_000)
    }

    private fun createChannel() {
        val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
            "connect_bridge",
            "DroidLink Live Bridge",
            NotificationManager.IMPORTANCE_LOW
        )
        nm.createNotificationChannel(channel)
    }

    private fun buildNotification(text: String): Notification {
        return NotificationCompat.Builder(this, "connect_bridge")
            .setContentTitle("DroidLink")
            .setContentText(text)
            .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
            .setOngoing(true)
            .build()
    }

    /**
     * Hands-free background LAN auto-reconnect: while disconnected, checks the same Wi-Fi
     * every 15s for the already-paired Mac (even if DHCP changed its IP) and silently reconnects
     * without touching the phone.
     */
    private fun startAutoLanReconnectLoop() {
        val runnable = object : Runnable {
            override fun run() {
                val shouldProbeLan =
                    !ConnectSocketClient.isConnected ||
                        ConnectSocketClient.isUsingRelay() ||
                        ConnectSocketClient.isStuckConnecting()
                if (shouldProbeLan && !discoveryRunning) {
                    val store = PairingStore(this@ConnectForegroundService)
                    val saved = store.load()
                    if (saved != null) {
                        discoveryRunning = true
                        Thread {
                            try {
                                val found = LanDiscovery.discover(1000)
                                val match = found.firstOrNull { it.name.equals(saved.name, ignoreCase = true) }
                                if (match != null) {
                                    val updated = saved.copy(
                                        host = match.host,
                                        port = match.port,
                                        altHosts = (listOf(saved.host) + saved.altHosts + match.altHosts)
                                            .map { it.trim() }
                                            .filter { it.isNotBlank() && it != match.host }
                                            .distinct()
                                    )
                                    store.save(updated)
                                    // Always upgrade straight to direct Wi-Fi LAN if disconnected, stuck, or currently on Relay!
                                    if (!ConnectSocketClient.isConnected || ConnectSocketClient.isUsingRelay() || ConnectSocketClient.isStuckConnecting()) {
                                        ConnectSocketClient.connect(updated, force = true, preferRelay = false)
                                    }
                                }
                            } catch (_: Exception) {
                            } finally {
                                discoveryRunning = false
                            }
                        }.start()
                    }
                }
                handler.postDelayed(this, 10_000)
            }
        }
        discoveryTicker = runnable
        handler.postDelayed(runnable, 1_500)
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // Auto-restart the live bridge if the user swipes DroidLink away from Recents
        if (PairingStore(this).load() != null) {
            try {
                val restartIntent = Intent(applicationContext, ConnectForegroundService::class.java)
                val pi = PendingIntent.getForegroundService(
                    applicationContext,
                    1002,
                    restartIntent,
                    PendingIntent.FLAG_ONE_SHOT or PendingIntent.FLAG_IMMUTABLE
                )
                val am = getSystemService(ALARM_SERVICE) as AlarmManager
                am.setAndAllowWhileIdle(
                    AlarmManager.ELAPSED_REALTIME_WAKEUP,
                    SystemClock.elapsedRealtime() + 1500L,
                    pi
                )
            } catch (_: Exception) {
                // On strict OEM builds, NotificationListenerService watchdog restarts us too
            }
        }
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        batteryTicker?.let { handler.removeCallbacks(it) }
        discoveryTicker?.let { handler.removeCallbacks(it) }
        phoneStateReceiver?.let {
            try { unregisterReceiver(it) } catch (_: Exception) {}
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            callCallback?.let { telephonyManager?.unregisterTelephonyCallback(it) }
        }
        FindMyPhoneHelper.stopRinging(this)
        transferPool.shutdownNow()
        ConnectSocketClient.removeStatusListener(statusListener)
        ConnectSocketClient.disconnect()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        @Volatile var currentCallState: String = "idle"
        @Volatile var lastCallerNumber: String? = null
        @Volatile var lastCallerName: String? = null

        fun start(context: Context) {
            val intent = Intent(context, ConnectForegroundService::class.java)
            context.startForegroundService(intent)
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, ConnectForegroundService::class.java))
        }
    }
}
