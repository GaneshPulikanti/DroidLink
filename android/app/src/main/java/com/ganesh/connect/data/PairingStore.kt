package com.ganesh.connect.data

import android.content.Context

class PairingStore(context: Context) {
    private val prefs = context.getSharedPreferences("connect_pairing", Context.MODE_PRIVATE)

    fun save(config: PairingConfig) {
        prefs.edit()
            .putString("host", config.host.trim())
            .putInt("port", config.port)
            .putString("token", config.token.trim())
            .putString("name", config.name)
            .apply()
    }

    fun load(): PairingConfig? {
        val host = prefs.getString("host", null) ?: return null
        val token = prefs.getString("token", null) ?: return null
        if (host.isBlank() || token.isBlank()) return null
        return PairingConfig(
            host = host,
            port = prefs.getInt("port", 8765),
            token = token,
            name = prefs.getString("name", "Mac Desktop") ?: "Mac Desktop"
        )
    }

    fun clear() {
        prefs.edit().clear().apply()
    }
}
