package com.ganesh.connect.service

import android.app.Notification
import android.app.RemoteInput
import android.content.Intent
import android.os.Bundle
import android.os.SystemClock
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import com.ganesh.connect.data.PairingStore
import com.ganesh.connect.data.Protocol
import com.ganesh.connect.net.ConnectSocketClient
import java.util.concurrent.ConcurrentHashMap

class ConnectNotificationListener : NotificationListenerService() {

    override fun onListenerConnected() {
        super.onListenerConnected()
        instance = this
        MediaSessionHelper.start(this)
        ensureBridgeAlive()
        if (ConnectSocketClient.isConnected) {
            pushActiveNotifications()
        }
    }

    override fun onListenerDisconnected() {
        MediaSessionHelper.stop()
        if (instance === this) instance = null
        super.onListenerDisconnected()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        if (!ConnectSocketClient.isConnected) {
            ensureBridgeAlive()
            return
        }
        sendNotification(sbn)
    }

    /**
     * System-bound watchdog: if ColorOS/Android killed our foreground service after
     * swiping DroidLink from Recents, restart it automatically (throttled to 30s).
     */
    private fun ensureBridgeAlive() {
        if (ConnectSocketClient.isActiveOrConnecting()) return
        val now = SystemClock.elapsedRealtime()
        if (now - lastRestartAttemptMs < 30_000L) return
        if (PairingStore(this).load() == null) return
        lastRestartAttemptMs = now
        try {
            ConnectForegroundService.start(this)
        } catch (_: Exception) {
            // ignore on strict background-start limits
        }
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification) {
        if (sbn.packageName == packageName) return
        replyActions.remove(sbn.key)
        if (sbn.key == activeCallNotifKey) {
            activeCallNotifKey = null
            activeCallActions = emptyList()
        }
        if (!ConnectSocketClient.isConnected) return
        ConnectSocketClient.send("notification_removed", mapOf("key" to sbn.key))
    }

    fun pushActiveNotifications() {
        try {
            val active = activeNotifications ?: return
            for (sbn in active) {
                sendNotification(sbn)
            }
        } catch (_: Exception) {
            // ignore
        }
    }

    private fun sendNotification(sbn: StatusBarNotification) {
        // Avoid mirroring our own foreground service notification
        if (sbn.packageName == packageName) return
        val n = sbn.notification ?: return
        // Skip silent group summary headers
        if ((n.flags and Notification.FLAG_GROUP_SUMMARY) != 0) return

        val extras = n.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()
        val shortText = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim().orEmpty()
        val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()?.trim().orEmpty()
        val subText = extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString()?.trim().orEmpty()
        val textLines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)
            ?.mapNotNull { it?.toString()?.trim()?.takeIf { s -> s.isNotEmpty() } }
            ?.joinToString("\n")
            .orEmpty()

        // Extract MessagingStyle conversation lines when available (WhatsApp, Gmail, Telegram)
        val styleMessages = try {
            @Suppress("DEPRECATION")
            val msgs = extras.getParcelableArray(Notification.EXTRA_MESSAGES)
            msgs?.mapNotNull { p ->
                val b = p as? Bundle ?: return@mapNotNull null
                val sender = b.getCharSequence("sender")?.toString()?.trim().orEmpty()
                val body = b.getCharSequence("text")?.toString()?.trim().orEmpty()
                when {
                    body.isEmpty() -> null
                    sender.isNotEmpty() && sender != title -> "$sender: $body"
                    else -> body
                }
            }?.joinToString("\n").orEmpty()
        } catch (_: Exception) {
            ""
        }

        // Preview text (compact) + full expanded text (for down-arrow chevron in Mac UI)
        val fullText = listOf(bigText, styleMessages, textLines, shortText)
            .filter { it.isNotBlank() }
            .maxByOrNull { it.length }
            .orEmpty()
        val previewText = shortText.ifBlank { fullText }

        if (title.isBlank() && fullText.isBlank()) return

        // Extract OTP from message body first so a numeric SMS sender shortcode (e.g. "56161176" / "92205")
        // is never mistaken for the actual 2FA code inside the notification text!
        val isNumericSender = title.replace(Regex("[+\\s()-]"), "").let { it.isNotEmpty() && it.all { ch -> ch.isDigit() } }
        val otpCode = Protocol.extractOtp(fullText)
            ?: if (!isNumericSender) Protocol.extractOtp("$title\n$fullText") else null

        val appName = try {
            val appInfo = packageManager.getApplicationInfo(sbn.packageName, 0)
            packageManager.getApplicationLabel(appInfo).toString()
        } catch (_: Exception) {
            sbn.packageName
        }

        // Detect RemoteInput quick-reply action (WhatsApp, Telegram, Messages, Instagram, etc.)
        val replyEntry = findReplyAction(n)
        if (replyEntry != null) {
            replyActions[sbn.key] = replyEntry
        } else {
            replyActions.remove(sbn.key)
        }

        val isExpandable = fullText.length > previewText.length + 12 ||
            fullText.contains("\n") ||
            fullText.length > 95

        ConnectSocketClient.send(
            "notification_posted",
            mapOf(
                "key" to sbn.key,
                "appName" to appName,
                "packageName" to sbn.packageName,
                "title" to title,
                "subText" to subText,
                "text" to previewText,
                "fullText" to fullText,
                "expandable" to isExpandable,
                "otpCode" to (otpCode ?: ""),
                "time" to sbn.postTime,
                "canReply" to (replyEntry != null),
                "replyLabel" to (replyEntry?.remoteInput?.label?.toString() ?: "Reply")
            )
        )

        val text = fullText

        // Android 13 hides phone numbers from TelephonyCallback; Dialer's CATEGORY_CALL
        // notification gives us the real caller name/number immediately.
        if (n.category == Notification.CATEGORY_CALL && (title.isNotBlank() || text.isNotBlank())) {
            val lower = text.lowercase()
            val isOutgoingOrActive =
                lower.contains("ongoing") ||
                    lower.contains("active") ||
                    lower.contains("speaking") ||
                    lower.contains("dialing") ||
                    lower.contains("dialling") ||
                    lower.contains("calling") ||
                    lower.contains("connecting") ||
                    lower.contains("on hold") ||
                    Regex("\\b\\d{1,2}:\\d{2}\\b").containsMatchIn(lower)

            val isIncoming = lower.contains("incoming")

            // Never downgrade an active/outgoing ("offhook") call back to "ringing"
            val callState = when {
                ConnectForegroundService.currentCallState == "offhook" -> "offhook"
                isOutgoingOrActive -> "offhook"
                isIncoming -> "ringing"
                ConnectForegroundService.currentCallState == "ringing" -> "ringing"
                else -> "offhook"
            }

            ConnectForegroundService.currentCallState = callState
            ConnectForegroundService.lastCallerName = title.ifBlank { ConnectForegroundService.lastCallerName }
            activeCallNotifKey = sbn.key
            activeCallActions = n.actions?.toList().orEmpty()
            ConnectSocketClient.send(
                "call_state",
                mapOf(
                    "state" to callState,
                    "number" to (ConnectForegroundService.lastCallerNumber ?: ""),
                    "contactName" to (ConnectForegroundService.lastCallerName ?: title)
                )
            )
        }
    }

    /**
     * Triggers Google Dialer's own ongoing-call notification action (Speaker, Mute, etc.).
     * Because the PendingIntent executes inside the Dialer UID, Android 13 lets it actually
     * switch the real cellular call audio route (unlike AudioManager.setCommunicationDevice).
     */
    fun triggerCallAudioAction(route: String): Pair<Boolean, String?> {
        val actions = activeCallActions
        if (actions.isEmpty()) {
            return false to "No Dialer call notification actions available"
        }

        val keywords = when (route) {
            "speaker" -> listOf("speaker", "loudspeaker")
            "earpiece" -> listOf("earpiece", "handset", "phone", "speaker") // "speaker" toggles back off if active
            "bluetooth" -> listOf("bluetooth", "headset", "bt")
            "mute" -> listOf("mute")
            "unmute" -> listOf("unmute", "mute")
            else -> emptyList()
        }

        val match = actions.firstOrNull { action ->
            val label = action.title?.toString()?.lowercase().orEmpty()
            keywords.any { kw ->
                when (route) {
                    "mute" -> label.contains("mute") && !label.contains("unmute")
                    else -> label.contains(kw)
                }
            }
        } ?: return false to "Dialer has no '$route' button on this call (available: ${actions.joinToString { it.title?.toString().orEmpty() }})"

        return try {
            match.actionIntent.send()
            true to null
        } catch (e: Exception) {
            false to (e.message ?: "Failed to invoke Dialer action")
        }
    }

    private fun findReplyAction(n: Notification): ReplyEntry? {
        val actions = n.actions ?: return null
        for (action in actions) {
            val inputs = action.remoteInputs ?: continue
            val input = inputs.firstOrNull { it.allowFreeFormInput } ?: inputs.firstOrNull() ?: continue
            if (action.actionIntent != null) {
                return ReplyEntry(action, input)
            }
        }
        return null
    }

    /**
     * Sends a quick-reply directly through the app's notification RemoteInput.
     * Works 100% while the phone is locked with its screen physically OFF.
     */
    fun replyToNotification(key: String, replyText: String): Pair<Boolean, String?> {
        val entry = replyActions[key]
            ?: return false to "Reply action is no longer available for this notification"
        return try {
            val intent = Intent()
            val results = Bundle().apply {
                putCharSequence(entry.remoteInput.resultKey, replyText)
            }
            RemoteInput.addResultsToIntent(arrayOf(entry.remoteInput), intent, results)
            entry.action.actionIntent.send(this, 0, intent)
            true to null
        } catch (e: Exception) {
            false to (e.message ?: "Failed to send reply")
        }
    }

    fun dismissRemote(key: String) {
        replyActions.remove(key)
        try {
            cancelNotification(key)
        } catch (_: Exception) {
            // ignore
        }
    }

    private data class ReplyEntry(
        val action: Notification.Action,
        val remoteInput: RemoteInput
    )

    companion object {
        var instance: ConnectNotificationListener? = null
        @Volatile private var lastRestartAttemptMs: Long = 0L
        @Volatile private var activeCallNotifKey: String? = null
        @Volatile private var activeCallActions: List<Notification.Action> = emptyList()
        private val replyActions = ConcurrentHashMap<String, ReplyEntry>()
    }
}
