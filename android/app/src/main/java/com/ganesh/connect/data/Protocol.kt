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
        if (body.isBlank()) return null
        val kwPattern = "(?:otp|one[- ]time\\s*(?:password|passcode|code)|authentication\\s*code|security\\s*code|verification\\s*code|2fa\\s*code|auth\\s*code|passcode|code|verification|verify|pin|login|2fa|two[- ]factor)"
        val kwRegex = Regex(kwPattern, RegexOption.IGNORE_CASE)
        if (!kwRegex.containsMatchIn(body)) return null

        // 1) Google-style G-123456 verification code
        Regex("\\bG-(\\d{4,8})\\b", RegexOption.IGNORE_CASE).find(body)?.groupValues?.get(1)?.let { return it }

        // 2) Digits immediately AFTER an OTP keyword (e.g. "Your GitHub authentication code is 482913")
        val afterKw = Regex(
            "$kwPattern\\s*(?:is|are|:|=|-|–|to|for)?\\s*(?:your|the|number|no\\.?|is|are|:|=|-|–)?\\s*(\\d{4,8})\\b",
            RegexOption.IGNORE_CASE
        )
        afterKw.find(body)?.groupValues?.get(1)?.let { return it }

        // 3) Digits immediately BEFORE an OTP keyword (e.g. "482913 is your verification code")
        val beforeKw = Regex(
            "(?<!\\+)\\b(\\d{4,8})\\b\\s+(?:is\\s+(?:your|the)\\s+)?(?:[a-z]+\\s+){0,2}$kwPattern",
            RegexOption.IGNORE_CASE
        )
        beforeKw.find(body)?.groupValues?.get(1)?.let { return it }

        // 4) Fallback: pick the best candidate nearest to a keyword (avoid years, phone prefixes, sender shortcodes)
        val kwPositions = kwRegex.findAll(body).map { it.range.first }.toList()
        val candidates = Regex("(?<![+\\d/-])(\\d{4,8})(?![\\d/-])").findAll(body).mapNotNull { m ->
            val v = m.groupValues[1]
            val num = v.toIntOrNull()
            // Skip plain calendar years when we have any other text context
            if (v.length == 4 && num != null && num in 2020..2035) return@mapNotNull null
            // Skip digits right after currency markers (Rs. 1500, INR 2500)
            val before = body.substring((m.range.first - 6).coerceAtLeast(0), m.range.first)
            if (Regex("(rs\\.?|inr|₹|\\$|€|£)\\s*$", RegexOption.IGNORE_CASE).containsMatchIn(before)) return@mapNotNull null
            val dist = kwPositions.minOfOrNull { kp -> kotlin.math.abs(m.range.first - kp) } ?: Int.MAX_VALUE
            Triple(v, dist, if (v.length == 6) 0 else 1)
        }.toList()

        return candidates.minWithOrNull(compareBy<Triple<String, Int, Int>> { it.third }.thenBy { it.second })?.first
    }
}
