package com.ganesh.connect.service

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.ganesh.connect.data.PairingStore

/**
 * Automatically restarts the DroidLink live bridge when the phone finishes booting
 * or immediately after an APK update (as long as the user already paired once).
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED &&
            intent.action != "android.intent.action.QUICKBOOT_POWERON" &&
            intent.action != Intent.ACTION_MY_PACKAGE_REPLACED
        ) return

        val store = PairingStore(context)
        if (store.load() != null) {
            try {
                ConnectForegroundService.start(context)
            } catch (_: Exception) {
                // On strict OEM builds, foreground start can be deferred until app open
            }
        }
    }
}
