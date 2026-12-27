package com.ganesh.connect.data

import android.content.Context

class PairingStore(context: Context) {
    private val prefs = context.getSharedPreferences("connect_pairing", Context.MODE_PRIVATE)

    fun save(config: PairingConfig) {
        val cleanAlts = config.altHosts
            .map { it.trim() }
            .filter { it.isNotBlank() && it != config.host.trim() }
            .distinct()
        prefs.edit()
            .putString("host", config.host.trim())
            .putString("altHosts", cleanAlts.joinToString(","))
            .putInt("port", config.port)
            .putString("token", config.token.trim())
            .putString("name", config.name)
            .putString("relayUrl", config.relayUrl.trim())
            .apply()
    }

    fun load(): PairingConfig? {
        val host = prefs.getString("host", null) ?: return null
        val token = prefs.getString("token", null) ?: return null
        if (host.isBlank() || token.isBlank()) return null
        val rawAlts = prefs.getString("altHosts", "").orEmpty()
        val alts = rawAlts.split(",")
            .map { it.trim() }
            .filter { it.isNotBlank() && it != host }
            .distinct()
        return PairingConfig(
            host = host,
            port = prefs.getInt("port", 8765),
            token = token,
            name = prefs.getString("name", "Mac Desktop") ?: "Mac Desktop",
            altHosts = alts,
            relayUrl = prefs.getString("relayUrl", "").orEmpty().trim()
        )
    }

    fun saveDeviceName(name: String) {
        prefs.edit().putString("customDeviceName", name.trim()).apply()
    }

    fun loadDeviceName(): String {
        return prefs.getString("customDeviceName", "").orEmpty().trim()
    }

    fun clear() {
        prefs.edit().clear().apply()
    }
}
