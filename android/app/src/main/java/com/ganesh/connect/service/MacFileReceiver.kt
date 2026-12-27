package com.ganesh.connect.service

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import androidx.core.app.NotificationCompat
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.util.concurrent.ConcurrentHashMap

/**
 * Reassembles chunked AES-256-GCM encrypted files received from Mac over the E2EE Relay
 * and saves them cleanly into Downloads/DroidLink/ on the phone.
 */
object MacFileReceiver {
    private const val CHANNEL_ID = "droidlink_files"

    private data class Incoming(
        val name: String,
        val mimeType: String,
        val totalSize: Long,
        val tempFile: File,
        var received: Long = 0L
    )

    private val active = ConcurrentHashMap<String, Incoming>()

    private fun sanitize(raw: String): String =
        raw.substringAfterLast('/')
            .substringAfterLast('\\')
            .replace(Regex("[^a-zA-Z0-9._()\\- ]"), "_")
            .trim()
            .ifBlank { "mac_file_${System.currentTimeMillis()}" }

    fun handleChunk(
        context: Context,
        transferId: String,
        rawName: String,
        mimeType: String,
        totalSize: Long,
        index: Int,
        base64Data: String,
        done: Boolean,
        onProgress: (name: String, received: Long, total: Long, done: Boolean, error: String?) -> Unit
    ) {
        try {
            val safeName = sanitize(rawName)
            val entry = if (index == 0 || !active.containsKey(transferId)) {
                val tmp = File(context.cacheDir, "mac_rx_${transferId.take(12)}.bin")
                if (tmp.exists()) tmp.delete()
                Incoming(safeName, mimeType.ifBlank { "application/octet-stream" }, totalSize, tmp).also {
                    active[transferId] = it
                }
            } else {
                active[transferId]!!
            }

            if (base64Data.isNotEmpty()) {
                val bytes = Base64.decode(base64Data, Base64.DEFAULT)
                FileOutputStream(entry.tempFile, true).use { it.write(bytes) }
                entry.received += bytes.size
            }

            if (!done) {
                onProgress(entry.name, entry.received, maxOf(entry.totalSize, entry.received), false, null)
                return
            }

            active.remove(transferId)
            val saved = saveTempToDownloads(context, entry.tempFile, entry.name, entry.mimeType)
            try { entry.tempFile.delete() } catch (_: Exception) {}

            if (saved) {
                postNotification(context, entry.name, entry.received)
                onProgress(entry.name, entry.received, maxOf(entry.totalSize, entry.received), true, null)
            } else {
                onProgress(entry.name, entry.received, entry.totalSize, true, "Could not save file to Downloads")
            }
        } catch (e: Exception) {
            active.remove(transferId)?.let { try { it.tempFile.delete() } catch (_: Exception) {} }
            onProgress(rawName, 0L, totalSize, true, e.message ?: "Download failed")
        }
    }

    private fun saveTempToDownloads(context: Context, temp: File, name: String, mime: String): Boolean {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, name)
                    put(MediaStore.Downloads.MIME_TYPE, mime)
                    put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/DroidLink")
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val resolver = context.contentResolver
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return false
                FileInputStream(temp).use { src ->
                    resolver.openOutputStream(uri)?.use { dst ->
                        src.copyTo(dst, 64 * 1024)
                    } ?: return false
                }
                values.clear()
                values.put(MediaStore.Downloads.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
                true
            } else {
                @Suppress("DEPRECATION")
                val dir = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    "DroidLink"
                )
                dir.mkdirs()
                temp.copyTo(File(dir, name), overwrite = true)
                true
            }
        } catch (_: Exception) {
            false
        }
    }

    private fun postNotification(context: Context, name: String, sizeBytes: Long) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, "DroidLink Received Files", NotificationManager.IMPORTANCE_DEFAULT)
        )
        val label = when {
            sizeBytes >= 1024L * 1024L -> String.format("%.1f MB", sizeBytes / (1024.0 * 1024.0))
            else -> "${maxOf(1L, sizeBytes / 1024L)} KB"
        }
        val notif = NotificationCompat.Builder(context, CHANNEL_ID)
            .setContentTitle("Downloaded from Mac")
            .setContentText("$name ($label) saved to Downloads/DroidLink")
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setAutoCancel(true)
            .build()
        nm.notify((System.currentTimeMillis() and 0x7FFF).toInt() + 5000, notif)
    }
}
