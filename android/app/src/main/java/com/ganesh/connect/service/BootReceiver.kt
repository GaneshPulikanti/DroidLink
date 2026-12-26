package com.ganesh.connect.service

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.ganesh.connect.data.PairingStore

/**
 * Automatically restarts the Connect live bridge when the phone finishes booting
 * (as long as the user already paired with their Mac once).
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED &&
            intent.action != "android.intent.action.QUICKBOOT_POWERON"
        ) return

        val store = PairingStore(context)
        if (store.load() != null) {
            try {
                ConnectForegroundService.start(context)
            } catch (_: Exception) {
                // On strict OEM builds, foreground start on boot can be deferred until app open
            }
        }
    }
}
