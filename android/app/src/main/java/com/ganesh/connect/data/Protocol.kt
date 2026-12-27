package com.ganesh.connect.data

import com.google.gson.Gson
import com.google.gson.JsonObject

data class PairingConfig(
    val host: String,
    val port: Int = 8765,
    val token: String,
    val name: String = "Mac Desktop",
    val altHosts: List<String> = emptyList(),
    val relayUrl: String = ""
)

data class SmsItem(
    val id: String,
    val address: String,
    val contactName: String? = null,
    val body: String,
    val date: Long,
    val type: String, // "inbox" | "sent"
    val read: Boolean = true,
    val otpCode: String? = null
)

data class CallLogItem(
    val id: String,
    val number: String,
    val contactName: String? = null,
    val type: String, // "incoming" | "outgoing" | "missed"
    val date: Long,
    val duration: Long
)

object Protocol {
    val gson = Gson()

    fun envelope(type: String, payload: Any, id: String? = null): String {
        val obj = JsonObject()
        obj.addProperty("type", type)
        if (id != null) obj.addProperty("id", id)
        obj.addProperty("timestamp", System.currentTimeMillis())
        obj.add("payload", gson.toJsonTree(payload))
        return gson.toJson(obj)
    }

    fun extractOtp(body: String): String? {
        val keyword = Regex("(otp|code|verification|verify|pin|passcode|login)", RegexOption.IGNORE_CASE)
        if (!keyword.containsMatchIn(body)) return null
        return Regex("\\b(\\d{4,8})\\b").find(body)?.groupValues?.get(1)
    }
}
