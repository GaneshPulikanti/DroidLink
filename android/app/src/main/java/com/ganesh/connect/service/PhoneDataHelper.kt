package com.ganesh.connect.service

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.provider.CallLog
import android.provider.ContactsContract
import android.provider.Telephony
import android.telephony.SubscriptionManager
import com.ganesh.connect.data.CallLogItem
import com.ganesh.connect.data.PairingStore
import com.ganesh.connect.data.Protocol
import com.ganesh.connect.data.SmsItem

object PhoneDataHelper {

    fun getBatteryStatus(context: Context): Map<String, Any> {
        val intent = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = intent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = intent?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
        val status = intent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val pct = if (level >= 0 && scale > 0) (level * 100 / scale) else 0
        val charging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
            status == BatteryManager.BATTERY_STATUS_FULL
        val customName = PairingStore(context).loadDeviceName()
        val displayName = customName.ifBlank {
            "${android.os.Build.MANUFACTURER.replaceFirstChar { it.uppercase() }} ${android.os.Build.MODEL}"
        }

        return mapOf(
            "deviceName" to displayName,
            "batteryLevel" to pct,
            "isCharging" to charging,
            "networkType" to "Wi-Fi / Mobile",
            "sims" to getActiveSims(context)
        )
    }

    @Suppress("MissingPermission", "DEPRECATION")
    fun getActiveSims(context: Context): List<Map<String, Any>> {
        return try {
            val sm = context.getSystemService(SubscriptionManager::class.java) ?: return emptyList()
            val list = sm.activeSubscriptionInfoList ?: return emptyList()
            list.sortedBy { it.simSlotIndex }.map { info ->
                val rawNumber = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    try { sm.getPhoneNumber(info.subscriptionId) } catch (_: Exception) { "" }
                } else {
                    info.number ?: ""
                }
                mapOf(
                    "slotIndex" to info.simSlotIndex,
                    "subscriptionId" to info.subscriptionId,
                    "displayName" to (info.displayName?.toString()?.takeIf { it.isNotBlank() } ?: "SIM ${info.simSlotIndex + 1}"),
                    "carrierName" to (info.carrierName?.toString()?.takeIf { it.isNotBlank() } ?: "SIM ${info.simSlotIndex + 1}"),
                    "number" to rawNumber.orEmpty()
                )
            }
        } catch (_: SecurityException) {
            emptyList()
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun lookupContactName(context: Context, phoneNumber: String): String? {
        if (phoneNumber.isBlank()) return null
        return try {
            val uri = Uri.withAppendedPath(
                ContactsContract.PhoneLookup.CONTENT_FILTER_URI,
                Uri.encode(phoneNumber)
            )
            context.contentResolver.query(
                uri,
                arrayOf(ContactsContract.PhoneLookup.DISPLAY_NAME),
                null,
                null,
                null
            )?.use { cursor ->
                if (cursor.moveToFirst()) cursor.getString(0) else null
            }
        } catch (_: SecurityException) {
            null
        } catch (_: Exception) {
            null
        }
    }

    fun readRecentSms(context: Context, limit: Int = 80): List<SmsItem> {
        val result = mutableListOf<SmsItem>()
        val nameCache = mutableMapOf<String, String?>()

        try {
            context.contentResolver.query(
                Telephony.Sms.CONTENT_URI,
                arrayOf(
                    Telephony.Sms._ID,
                    Telephony.Sms.ADDRESS,
                    Telephony.Sms.BODY,
                    Telephony.Sms.DATE,
                    Telephony.Sms.TYPE,
                    Telephony.Sms.READ
                ),
                null,
                null,
                "${Telephony.Sms.DATE} DESC"
            )?.use { cursor ->
                var count = 0
                while (cursor.moveToNext() && count < limit) {
                    val id = cursor.getString(0) ?: continue
                    val address = cursor.getString(1) ?: "Unknown"
                    val body = cursor.getString(2) ?: ""
                    val date = cursor.getLong(3)
                    val typeCode = cursor.getInt(4)
                    val read = cursor.getInt(5) == 1
                    val type = if (typeCode == Telephony.Sms.MESSAGE_TYPE_SENT) "sent" else "inbox"

                    val contact = nameCache.getOrPut(address) {
                        lookupContactName(context, address)
                    }

                    result.add(
                        SmsItem(
                            id = id,
                            address = address,
                            contactName = contact,
                            body = body,
                            date = date,
                            type = type,
                            read = read,
                            otpCode = if (type == "inbox") Protocol.extractOtp(body) else null
                        )
                    )
                    count++
                }
            }
        } catch (_: SecurityException) {
            // Permission not granted yet
        }
        return result
    }

    fun readContacts(context: Context, limit: Int = 1500): List<Map<String, String>> {
        val result = mutableListOf<Map<String, String>>()
        val seenKeys = mutableSetOf<String>()
        try {
            context.contentResolver.query(
                ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                arrayOf(
                    ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                    ContactsContract.CommonDataKinds.Phone.NUMBER
                ),
                null,
                null,
                "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} COLLATE NOCASE ASC"
            )?.use { cursor ->
                while (cursor.moveToNext() && result.size < limit) {
                    val name = cursor.getString(0)?.trim().orEmpty()
                    val rawNumber = cursor.getString(1)?.trim().orEmpty()
                    val digits = rawNumber.filter { it.isDigit() }
                    if (rawNumber.isBlank() || digits.length < 7) continue
                    val dedupKey = if (digits.length > 10) digits.takeLast(10) else digits
                    if (!seenKeys.add(dedupKey)) continue
                    result.add(
                        mapOf(
                            "name" to name.ifBlank { rawNumber },
                            "number" to rawNumber
                        )
                    )
                }
            }
        } catch (_: SecurityException) {
            // READ_CONTACTS not granted yet
        } catch (_: Exception) {
        }
        return result
    }

    fun readRecentCalls(context: Context, limit: Int = 40): List<CallLogItem> {
        val result = mutableListOf<CallLogItem>()
        try {
            context.contentResolver.query(
                CallLog.Calls.CONTENT_URI,
                arrayOf(
                    CallLog.Calls._ID,
                    CallLog.Calls.NUMBER,
                    CallLog.Calls.CACHED_NAME,
                    CallLog.Calls.TYPE,
                    CallLog.Calls.DATE,
                    CallLog.Calls.DURATION
                ),
                null,
                null,
                "${CallLog.Calls.DATE} DESC"
            )?.use { cursor ->
                var count = 0
                while (cursor.moveToNext() && count < limit) {
                    val id = cursor.getString(0) ?: continue
                    val number = cursor.getString(1) ?: "Unknown"
                    val cachedName = cursor.getString(2)
                    val typeCode = cursor.getInt(3)
                    val date = cursor.getLong(4)
                    val duration = cursor.getLong(5)
                    val type = when (typeCode) {
                        CallLog.Calls.OUTGOING_TYPE -> "outgoing"
                        CallLog.Calls.MISSED_TYPE -> "missed"
                        else -> "incoming"
                    }
                    result.add(
                        CallLogItem(
                            id = id,
                            number = number,
                            contactName = cachedName?.takeIf { it.isNotBlank() },
                            type = type,
                            date = date,
                            duration = duration
                        )
                    )
                    count++
                }
            }
        } catch (_: SecurityException) {
            // Permission not granted yet
        }
        return result
    }
}
