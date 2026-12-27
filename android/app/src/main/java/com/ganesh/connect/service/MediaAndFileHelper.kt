package com.ganesh.connect.service

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.util.Size
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream

/**
 * Handles remote Photos gallery browsing (with thumbnails & full-res download)
 * and Mac -> Phone file transfer into Downloads/DroidLink/.
 * Works 100% while the phone is locked with its screen OFF.
 */
object MediaAndFileHelper {
    private const val THUMB_SIZE_PX = 240
    private const val THUMB_QUALITY = 66
    private const val MAX_FULL_BYTES = 14 * 1024 * 1024 // 14 MB cap over WebSocket JSON
    private const val FILE_CHANNEL_ID = "droidlink_files"

    fun hasPhotosPermission(context: Context): Boolean {
        val perm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            Manifest.permission.READ_MEDIA_IMAGES
        } else {
            Manifest.permission.READ_EXTERNAL_STORAGE
        }
        return ContextCompat.checkSelfPermission(context, perm) == PackageManager.PERMISSION_GRANTED
    }

    fun listRecentPhotos(context: Context, limit: Int = 24, offset: Int = 0): Map<String, Any> {
        if (!hasPhotosPermission(context)) {
            return mapOf(
                "permissionGranted" to false,
                "items" to emptyList<Map<String, Any>>(),
                "total" to 0,
                "offset" to offset,
                "hasMore" to false
            )
        }

        val items = mutableListOf<Map<String, Any>>()
        var total = 0
        val projection = arrayOf(
            MediaStore.Images.Media._ID,
            MediaStore.Images.Media.DISPLAY_NAME,
            MediaStore.Images.Media.MIME_TYPE,
            MediaStore.Images.Media.SIZE,
            MediaStore.Images.Media.DATE_ADDED,
            MediaStore.Images.Media.WIDTH,
            MediaStore.Images.Media.HEIGHT
        )

        try {
            context.contentResolver.query(
                MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                projection,
                null,
                null,
                "${MediaStore.Images.Media.DATE_ADDED} DESC"
            )?.use { cursor ->
                total = cursor.count
                if (offset < total) {
                    cursor.moveToPosition(offset - 1)
                    while (cursor.moveToNext() && items.size < limit) {
                        val id = cursor.getLong(0)
                        val name = cursor.getString(1) ?: "photo_$id.jpg"
                        val mime = cursor.getString(2) ?: "image/jpeg"
                        val size = cursor.getLong(3)
                        val dateAdded = cursor.getLong(4) * 1000L
                        val width = cursor.getInt(5)
                        val height = cursor.getInt(6)

                        val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
                        val thumb = createThumbnailBase64(context, uri)
                        items.add(
                            mapOf(
                                "id" to id.toString(),
                                "name" to name,
                                "mimeType" to mime,
                                "size" to size,
                                "dateAdded" to dateAdded,
                                "width" to width,
                                "height" to height,
                                "thumb" to thumb
                            )
                        )
                    }
                }
            }
        } catch (_: SecurityException) {
            return mapOf(
                "permissionGranted" to false,
                "items" to emptyList<Map<String, Any>>(),
                "total" to 0,
                "offset" to offset,
                "hasMore" to false
            )
        } catch (_: Exception) {
        }

        return mapOf(
            "permissionGranted" to true,
            "items" to items,
            "total" to total,
            "offset" to offset,
            "hasMore" to (offset + items.size < total)
        )
    }

    private fun createThumbnailBase64(context: Context, uri: Uri): String {
        val bmp = try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                context.contentResolver.loadThumbnail(uri, Size(THUMB_SIZE_PX, THUMB_SIZE_PX), null)
            } else {
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                context.contentResolver.openInputStream(uri)?.use {
                    BitmapFactory.decodeStream(it, null, bounds)
                }
                var sample = 1
                while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= THUMB_SIZE_PX) {
                    sample *= 2
                }
                val opts = BitmapFactory.Options().apply { inSampleSize = sample }
                context.contentResolver.openInputStream(uri)?.use {
                    BitmapFactory.decodeStream(it, null, opts)
                }
            }
        } catch (_: Exception) {
            null
        } ?: return ""

        return try {
            val out = ByteArrayOutputStream(8 * 1024)
            bmp.compress(Bitmap.CompressFormat.JPEG, THUMB_QUALITY, out)
            Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
        } catch (_: Exception) {
            ""
        } finally {
            bmp.recycle()
        }
    }

    fun readFullPhoto(context: Context, idStr: String): Map<String, Any>? {
        val id = idStr.toLongOrNull() ?: return null
        val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)

        var name = "photo_$id.jpg"
        var mime = "image/jpeg"
        try {
            context.contentResolver.query(
                uri,
                arrayOf(MediaStore.Images.Media.DISPLAY_NAME, MediaStore.Images.Media.MIME_TYPE),
                null,
                null,
                null
            )?.use { c ->
                if (c.moveToFirst()) {
                    name = c.getString(0) ?: name
                    mime = c.getString(1) ?: mime
                }
            }
        } catch (_: Exception) {
        }

        val rawBytes = try {
            context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
        } catch (_: Exception) {
            null
        } ?: return null

        val finalBytes: ByteArray
        val finalMime: String
        if (rawBytes.size > MAX_FULL_BYTES) {
            val bmp = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size) ?: return null
            val out = ByteArrayOutputStream(512 * 1024)
            bmp.compress(Bitmap.CompressFormat.JPEG, 86, out)
            bmp.recycle()
            finalBytes = out.toByteArray()
            finalMime = "image/jpeg"
        } else {
            finalBytes = rawBytes
            finalMime = mime
        }

        return mapOf(
            "id" to idStr,
            "name" to name,
            "mimeType" to finalMime,
            "size" to finalBytes.size,
            "data" to Base64.encodeToString(finalBytes, Base64.NO_WRAP)
        )
    }

    fun saveIncomingFile(
        context: Context,
        rawName: String,
        mimeType: String,
        base64Data: String
    ): Pair<Boolean, String> {
        val safeName = rawName
            .substringAfterLast('/')
            .substringAfterLast('\\')
            .replace(Regex("[^a-zA-Z0-9._()\\- ]"), "_")
            .trim()
            .ifBlank { "droidlink_${System.currentTimeMillis()}" }

        val bytes = try {
            Base64.decode(base64Data, Base64.DEFAULT)
        } catch (e: Exception) {
            return false to "Invalid file encoding"
        }

        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                    put(MediaStore.Downloads.MIME_TYPE, mimeType.ifBlank { "application/octet-stream" })
                    put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/DroidLink")
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val resolver = context.contentResolver
                val itemUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: return false to "Could not create file in Downloads"
                resolver.openOutputStream(itemUri)?.use { it.write(bytes) }
                values.clear()
                values.put(MediaStore.Downloads.IS_PENDING, 0)
                resolver.update(itemUri, values, null, null)
            } else {
                @Suppress("DEPRECATION")
                val dir = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    "DroidLink"
                )
                dir.mkdirs()
                FileOutputStream(File(dir, safeName)).use { it.write(bytes) }
            }

            postFileReceivedNotification(context, safeName, bytes.size)
            true to "Saved to Downloads/DroidLink/$safeName"
        } catch (e: Exception) {
            false to (e.message ?: "Failed to save file")
        }
    }

    private fun postFileReceivedNotification(context: Context, name: String, sizeBytes: Int) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
            FILE_CHANNEL_ID,
            "DroidLink Received Files",
            NotificationManager.IMPORTANCE_DEFAULT
        )
        nm.createNotificationChannel(channel)
        val sizeKb = maxOf(1, sizeBytes / 1024)
        val notif = NotificationCompat.Builder(context, FILE_CHANNEL_ID)
            .setContentTitle("Received from Mac")
            .setContentText("$name ($sizeKb KB) saved to Downloads/DroidLink")
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setAutoCancel(true)
            .build()
        nm.notify((System.currentTimeMillis() and 0x7FFF).toInt() + 4000, notif)
    }
}
