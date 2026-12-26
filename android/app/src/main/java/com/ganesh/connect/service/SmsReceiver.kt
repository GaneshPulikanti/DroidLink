package com.ganesh.connect.service

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import com.ganesh.connect.data.Protocol
import com.ganesh.connect.net.ConnectSocketClient

class SmsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
        if (!ConnectSocketClient.isConnected) return

        val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent)
        val grouped = messages.groupBy { it.displayOriginatingAddress ?: "Unknown" }

        for ((address, parts) in grouped) {
            val body = parts.joinToString(separator = "") { it.displayMessageBody ?: "" }
            val contact = PhoneDataHelper.lookupContactName(context, address)
            val otp = Protocol.extractOtp(body)

            ConnectSocketClient.send(
                "sms_received",
                mapOf(
                    "id" to "rx-${System.currentTimeMillis()}-${address.hashCode()}",
                    "address" to address,
                    "contactName" to (contact ?: ""),
                    "body" to body,
                    "date" to System.currentTimeMillis(),
                    "otpCode" to (otp ?: "")
                )
            )
        }
    }
}
