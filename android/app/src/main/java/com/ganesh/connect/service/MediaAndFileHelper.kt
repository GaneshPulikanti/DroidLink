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
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Base64
import android.util.Size
import android.webkit.MimeTypeMap
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.UUID

/**
 * Handles remote Photos gallery browsing (with thumbnails & full-res download)
 * and Mac -> Phone file transfer into Downloads/DroidLink/.
 * Works 100% while the phone is locked with its screen OFF.
 */
object MediaAndFileHelper {
    private const val THUMB_SIZE_PX = 240
    private const val THUMB_QUALITY = 66
    private const val PREVIEW_MAX_PX = 1600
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

    fun hasAllFilesPermission(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Environment.isExternalStorageManager()
        } else {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.READ_EXTERNAL_STORAGE
            ) == PackageManager.PERMISSION_GRANTED
        }
    }

    private fun hasMediaPermission(context: Context, category: String): Boolean {
        if (hasAllFilesPermission(context)) return true
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            when (category) {
                "videos" -> ContextCompat.checkSelfPermission(context, Manifest.permission.READ_MEDIA_VIDEO) == PackageManager.PERMISSION_GRANTED
                "audio" -> ContextCompat.checkSelfPermission(context, Manifest.permission.READ_MEDIA_AUDIO) == PackageManager.PERMISSION_GRANTED
                else -> true // Downloads owned by DroidLink don't require extra permission
            }
        } else {
            ContextCompat.checkSelfPermission(context, Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED
        }
    }

    private fun guessMimeType(fileName: String): String {
        val ext = fileName.substringAfterLast('.', "").lowercase()
        return if (ext.isNotBlank()) {
            MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "application/octet-stream"
        } else {
            "application/octet-stream"
        }
    }

    /**
     * Lists folders and files on internal phone storage (when All Files Access is granted),
     * or falls back to MediaStore categories (videos / audio / downloads).
     */
    fun listPhoneFiles(
        context: Context,
        category: String = "storage",
        relativePath: String = "",
        limit: Int = 120
    ): Map<String, Any> {
        val allFilesOk = hasAllFilesPermission(context)

        if (category == "videos" || category == "audio" || (category == "downloads" && !allFilesOk)) {
            return listMediaCategory(context, category, allFilesOk, limit)
        }

        if (!allFilesOk) {
            val shortcuts = listOf("Download", "Documents", "DCIM", "Pictures", "Movies", "Music")
            return mapOf(
                "allFilesGranted" to false,
                "category" to category,
                "path" to "",
                "parentPath" to "",
                "shortcuts" to shortcuts,
                "entries" to emptyList<Map<String, Any>>()
            )
        }

        return try {
            val root = Environment.getExternalStorageDirectory().canonicalFile
            val cleanRel = relativePath.trim().trimStart('/').replace("..", "")
            val target = if (cleanRel.isBlank()) root else File(root, cleanRel).canonicalFile
            if (!target.path.startsWith(root.path)) {
                return mapOf(
                    "allFilesGranted" to true,
                    "category" to "storage",
                    "path" to "",
                    "parentPath" to "",
                    "entries" to emptyList<Map<String, Any>>(),
                    "error" to "Invalid folder path"
                )
            }

            val effectiveCat = if (category == "downloads" && cleanRel.isBlank()) "storage" else category
            val browseDir = if (category == "downloads" && cleanRel.isBlank()) {
                File(root, "Download").takeIf { it.exists() && it.isDirectory } ?: root
            } else {
                target
            }

            val actualRel = if (browseDir.path == root.path) {
                ""
            } else {
                browseDir.path.removePrefix(root.path).trimStart('/')
            }
            val parentRel = if (actualRel.contains('/')) actualRel.substringBeforeLast('/') else ""

            val rawChildren = browseDir.listFiles()?.toList().orEmpty()
                .filter { !it.name.startsWith(".") }
            val sorted = rawChildren.sortedWith(
                compareByDescending<File> { it.isDirectory }
                    .thenBy(String.CASE_INSENSITIVE_ORDER) { it.name }
            )

            val entries = sorted.take(250).map { f ->
                val rel = f.canonicalFile.path.removePrefix(root.path).trimStart('/')
                mapOf(
                    "id" to rel,
                    "name" to f.name,
                    "path" to rel,
                    "isDir" to f.isDirectory,
                    "size" to if (f.isFile) f.length() else 0L,
                    "modified" to f.lastModified(),
                    "mimeType" to if (f.isDirectory) "inode/directory" else guessMimeType(f.name),
                    "itemCount" to if (f.isDirectory) (f.list()?.size ?: 0) else 0,
                    "source" to "storage"
                )
            }

            mapOf(
                "allFilesGranted" to true,
                "category" to effectiveCat,
                "path" to actualRel,
                "parentPath" to parentRel,
                "hasParent" to actualRel.isNotBlank(),
                "entries" to entries
            )
        } catch (e: Exception) {
            mapOf(
                "allFilesGranted" to allFilesOk,
                "category" to category,
                "path" to relativePath,
                "parentPath" to "",
                "entries" to emptyList<Map<String, Any>>(),
                "error" to (e.message ?: "Could not read folder")
            )
        }
    }

    private fun listMediaCategory(
        context: Context,
        category: String,
        allFilesOk: Boolean,
        limit: Int
    ): Map<String, Any> {
        if (!hasMediaPermission(context, category)) {
            return mapOf(
                "allFilesGranted" to allFilesOk,
                "permissionNeeded" to true,
                "category" to category,
                "path" to "",
                "entries" to emptyList<Map<String, Any>>()
            )
        }

        val collectionUri = when (category) {
            "videos" -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI
            "audio" -> MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
            else -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                MediaStore.Downloads.EXTERNAL_CONTENT_URI
            } else {
                MediaStore.Files.getContentUri("external")
            }
        }

        val entries = mutableListOf<Map<String, Any>>()
        val projection = arrayOf(
            MediaStore.MediaColumns._ID,
            MediaStore.MediaColumns.DISPLAY_NAME,
            MediaStore.MediaColumns.SIZE,
            MediaStore.MediaColumns.DATE_MODIFIED,
            MediaStore.MediaColumns.MIME_TYPE
        )
        try {
            context.contentResolver.query(
                collectionUri,
                projection,
                null,
                null,
                "${MediaStore.MediaColumns.DATE_MODIFIED} DESC"
            )?.use { c ->
                while (c.moveToNext() && entries.size < limit) {
                    val id = c.getLong(0)
                    val name = c.getString(1) ?: continue
                    val size = c.getLong(2)
                    val modified = c.getLong(3) * 1000L
                    val mime = c.getString(4) ?: guessMimeType(name)
                    entries.add(
                        mapOf(
                            "id" to id.toString(),
                            "name" to name,
                            "path" to "",
                            "isDir" to false,
                            "size" to size,
                            "modified" to modified,
                            "mimeType" to mime,
                            "source" to category
                        )
                    )
                }
            }
        } catch (_: Exception) {
        }

        return mapOf(
            "allFilesGranted" to allFilesOk,
            "category" to category,
            "path" to "",
            "hasParent" to false,
            "entries" to entries
        )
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

    fun listRecentVideos(context: Context, limit: Int = 24, offset: Int = 0): Map<String, Any> {
        if (!hasMediaPermission(context, "videos")) {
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
            MediaStore.Video.Media._ID,
            MediaStore.Video.Media.DISPLAY_NAME,
            MediaStore.Video.Media.MIME_TYPE,
            MediaStore.Video.Media.SIZE,
            MediaStore.Video.Media.DATE_ADDED,
            MediaStore.Video.Media.DURATION,
            MediaStore.Video.Media.WIDTH,
            MediaStore.Video.Media.HEIGHT
        )

        try {
            context.contentResolver.query(
                MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
                projection,
                null,
                null,
                "${MediaStore.Video.Media.DATE_ADDED} DESC"
            )?.use { cursor ->
                total = cursor.count
                if (offset < total) {
                    cursor.moveToPosition(offset - 1)
                    while (cursor.moveToNext() && items.size < limit) {
                        val id = cursor.getLong(0)
                        val name = cursor.getString(1) ?: "video_$id.mp4"
                        val mime = cursor.getString(2) ?: "video/mp4"
                        val size = cursor.getLong(3)
                        val dateAdded = cursor.getLong(4) * 1000L
                        val durationMs = cursor.getLong(5)
                        val width = cursor.getInt(6)
                        val height = cursor.getInt(7)

                        val uri = ContentUris.withAppendedId(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, id)
                        val thumb = createVideoThumbnailBase64(context, id, uri)
                        items.add(
                            mapOf(
                                "id" to id.toString(),
                                "name" to name,
                                "mimeType" to mime,
                                "size" to size,
                                "dateAdded" to dateAdded,
                                "durationMs" to durationMs,
                                "width" to width,
                                "height" to height,
                                "thumb" to thumb,
                                "source" to "videos"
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

    private fun createVideoThumbnailBase64(context: Context, id: Long, uri: Uri): String {
        val bmp = try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                context.contentResolver.loadThumbnail(uri, Size(THUMB_SIZE_PX, THUMB_SIZE_PX), null)
            } else {
                @Suppress("DEPRECATION")
                MediaStore.Video.Thumbnails.getThumbnail(
                    context.contentResolver,
                    id,
                    MediaStore.Video.Thumbnails.MINI_KIND,
                    null
                )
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

    /**
     * Produces a crisp, EXIF-oriented HD preview (max 1600px, ~120-350 KB JPEG) in <200ms
     * even for 13 MB / 24 MP Nikon or HEIC photos — zero WebSocket stall & minimal RAM.
     * Use uploadPhotoToMac ("Stream Original") to transfer the untouched full-size original.
     */
    fun readFullPhoto(context: Context, idStr: String): Map<String, Any>? {
        val id = idStr.toLongOrNull() ?: return null
        val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)

        var name = "photo_$id.jpg"
        var origSize = 0L
        try {
            context.contentResolver.query(
                uri,
                arrayOf(MediaStore.Images.Media.DISPLAY_NAME, MediaStore.Images.Media.SIZE),
                null,
                null,
                null
            )?.use { c ->
                if (c.moveToFirst()) {
                    name = c.getString(0) ?: name
                    origSize = c.getLong(1)
                }
            }
        } catch (_: Exception) {
        }

        // Fast path: inspect bounds without loading full pixels into RAM
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        try {
            context.contentResolver.openInputStream(uri)?.use {
                BitmapFactory.decodeStream(it, null, bounds)
            }
        } catch (_: Exception) {
            return null
        }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
            // Fallback for uncommon formats (API 28+ ImageDecoder handles HEIC/AVIF reliably)
            return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                try {
                    val src = android.graphics.ImageDecoder.createSource(context.contentResolver, uri)
                    val bmp = android.graphics.ImageDecoder.decodeBitmap(src) { decoder, info, _ ->
                        val maxDim = maxOf(info.size.width, info.size.height)
                        if (maxDim > PREVIEW_MAX_PX) {
                            val scale = PREVIEW_MAX_PX.toFloat() / maxDim.toFloat()
                            decoder.setTargetSize(
                                maxOf(1, (info.size.width * scale).toInt()),
                                maxOf(1, (info.size.height * scale).toInt())
                            )
                        }
                    }
                    val out = ByteArrayOutputStream(160 * 1024)
                    bmp.compress(Bitmap.CompressFormat.JPEG, 82, out)
                    bmp.recycle()
                    val previewBytes = out.toByteArray()
                    mapOf(
                        "id" to idStr,
                        "name" to name,
                        "mimeType" to "image/jpeg",
                        "size" to origSize,
                        "preview" to true,
                        "data" to Base64.encodeToString(previewBytes, Base64.NO_WRAP)
                    )
                } catch (_: Exception) {
                    null
                }
            } else {
                null
            }
        }

        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= PREVIEW_MAX_PX) {
            sample *= 2
        }

        val decodeOpts = BitmapFactory.Options().apply {
            inSampleSize = sample
            inPreferredConfig = Bitmap.Config.RGB_565 // Half RAM, plenty for crisp previews
        }
        val decoded = try {
            context.contentResolver.openInputStream(uri)?.use {
                BitmapFactory.decodeStream(it, null, decodeOpts)
            }
        } catch (_: Exception) {
            null
        } ?: return null

        val orientation = try {
            context.contentResolver.openInputStream(uri)?.use {
                ExifInterface(it).getAttributeInt(
                    ExifInterface.TAG_ORIENTATION,
                    ExifInterface.ORIENTATION_NORMAL
                )
            } ?: ExifInterface.ORIENTATION_NORMAL
        } catch (_: Exception) {
            ExifInterface.ORIENTATION_NORMAL
        }

        val degrees = when (orientation) {
            ExifInterface.ORIENTATION_ROTATE_90 -> 90f
            ExifInterface.ORIENTATION_ROTATE_180 -> 180f
            ExifInterface.ORIENTATION_ROTATE_270 -> 270f
            else -> 0f
        }

        val oriented = if (degrees != 0f) {
            try {
                val m = Matrix().apply { postRotate(degrees) }
                val rot = Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, m, true)
                if (rot !== decoded) decoded.recycle()
                rot
            } catch (_: Exception) {
                decoded
            }
        } else {
            decoded
        }

        val finalBytes = try {
            val out = ByteArrayOutputStream(192 * 1024)
            oriented.compress(Bitmap.CompressFormat.JPEG, 82, out)
            out.toByteArray()
        } catch (_: Exception) {
            return null
        } finally {
            oriented.recycle()
        }

        return mapOf(
            "id" to idStr,
            "name" to name,
            "mimeType" to "image/jpeg",
            "size" to if (origSize > 0) origSize else finalBytes.size.toLong(),
            "preview" to true,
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

            postFileReceivedNotification(context, safeName, bytes.size.toLong())
            true to "Saved to Downloads/DroidLink/$safeName"
        } catch (e: Exception) {
            false to (e.message ?: "Failed to save file")
        }
    }

    private fun sanitizeName(rawName: String): String {
        return rawName
            .substringAfterLast('/')
            .substringAfterLast('\\')
            .replace(Regex("[^a-zA-Z0-9._()\\- ]"), "_")
            .trim()
            .ifBlank { "droidlink_${System.currentTimeMillis()}" }
    }

    private fun uniqueLegacyFile(dir: File, safeName: String): File {
        dir.mkdirs()
        var candidate = File(dir, safeName)
        if (!candidate.exists()) return candidate
        val dot = safeName.lastIndexOf('.')
        val base = if (dot > 0) safeName.substring(0, dot) else safeName
        val ext = if (dot > 0) safeName.substring(dot) else ""
        var i = 1
        while (candidate.exists()) {
            candidate = File(dir, "$base ($i)$ext")
            i += 1
        }
        return candidate
    }

    /**
     * High-speed raw binary streaming download (Mac -> Phone) over HTTP port 8767.
     * Supports multi-GB files with constant ~128 KB RAM usage.
     */
    fun downloadOfferedFile(
        context: Context,
        host: String,
        port: Int,
        token: String,
        transferId: String,
        rawName: String,
        mimeType: String,
        expectedSize: Long,
        onProgress: ((transferred: Long, total: Long, done: Boolean, error: String?) -> Unit)? = null
    ): Pair<Boolean, String> {
        val safeName = sanitizeName(rawName)
        val resolver = context.contentResolver
        var pendingUri: Uri? = null
        var legacyFile: File? = null
        var conn: HttpURLConnection? = null
        var transferred = 0L

        return try {
            val url = URL("http://$host:$port/download/$transferId")
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 10_000
                readTimeout = 60_000
                setRequestProperty("X-DroidLink-Token", token)
            }

            val code = conn.responseCode
            if (code !in 200..299) {
                val msg = "Download HTTP $code"
                onProgress?.invoke(0L, expectedSize, true, msg)
                return false to msg
            }

            val total = if (expectedSize > 0) expectedSize else conn.contentLengthLong.coerceAtLeast(0L)
            val outStream = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                    put(MediaStore.Downloads.MIME_TYPE, mimeType.ifBlank { "application/octet-stream" })
                    put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/DroidLink")
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val itemUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: throw IllegalStateException("Could not create file in Downloads")
                pendingUri = itemUri
                resolver.openOutputStream(itemUri)
                    ?: throw IllegalStateException("Could not open Downloads output stream")
            } else {
                @Suppress("DEPRECATION")
                val dir = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    "DroidLink"
                )
                val dest = uniqueLegacyFile(dir, safeName)
                legacyFile = dest
                FileOutputStream(dest)
            }

            var lastEmit = 0L
            conn.inputStream.use { input ->
                outStream.use { output ->
                    val buffer = ByteArray(128 * 1024)
                    while (true) {
                        val read = input.read(buffer)
                        if (read == -1) break
                        output.write(buffer, 0, read)
                        transferred += read
                        val now = System.currentTimeMillis()
                        if (now - lastEmit > 160L) {
                            lastEmit = now
                            onProgress?.invoke(transferred, total, false, null)
                        }
                    }
                    output.flush()
                }
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && pendingUri != null) {
                val doneValues = ContentValues().apply {
                    put(MediaStore.Downloads.IS_PENDING, 0)
                }
                resolver.update(pendingUri!!, doneValues, null, null)
                pendingUri = null
            }

            onProgress?.invoke(transferred, maxOf(total, transferred), true, null)
            postFileReceivedNotification(context, safeName, transferred)
            true to "Saved to Downloads/DroidLink/$safeName"
        } catch (e: Exception) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && pendingUri != null) {
                try {
                    resolver.delete(pendingUri!!, null, null)
                } catch (_: Exception) {
                }
            }
            legacyFile?.let {
                try {
                    if (it.exists()) it.delete()
                } catch (_: Exception) {
                }
            }
            val msg = e.message ?: "Download failed"
            onProgress?.invoke(transferred, expectedSize, true, msg)
            false to msg
        } finally {
            conn?.disconnect()
        }
    }

    /**
     * High-speed raw binary streaming upload (Phone -> Mac) over HTTP port 8767.
     * Supports multi-GB videos & batch selections with constant ~128 KB RAM usage.
     */
    fun uploadUriToMac(
        context: Context,
        host: String,
        port: Int,
        token: String,
        uri: Uri,
        explicitName: String? = null,
        onProgress: ((transferId: String, name: String, transferred: Long, total: Long, done: Boolean, error: String?) -> Unit)? = null
    ): Pair<Boolean, String> {
        val resolver = context.contentResolver
        var displayName = explicitName ?: "phone_file_${System.currentTimeMillis()}"
        var size = -1L

        try {
            resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    if (explicitName == null) {
                        val nIdx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                        if (nIdx >= 0 && !c.isNull(nIdx)) displayName = c.getString(nIdx)
                    }
                    val sIdx = c.getColumnIndex(OpenableColumns.SIZE)
                    if (sIdx >= 0 && !c.isNull(sIdx)) size = c.getLong(sIdx)
                }
            }
        } catch (_: Exception) {
        }

        val safeName = sanitizeName(displayName)
        val transferId = UUID.randomUUID().toString()
        val mime = resolver.getType(uri) ?: "application/octet-stream"
        var conn: HttpURLConnection? = null
        var transferred = 0L

        return try {
            val encodedName = URLEncoder.encode(safeName, "UTF-8")
            val sizeParam = if (size > 0) size else 0L
            val url = URL("http://$host:$port/upload?name=$encodedName&id=$transferId&size=$sizeParam")
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "PUT"
                doOutput = true
                connectTimeout = 10_000
                readTimeout = 60_000
                setRequestProperty("X-DroidLink-Token", token)
                setRequestProperty("Content-Type", mime)
                if (size > 0) {
                    setFixedLengthStreamingMode(size)
                } else {
                    setChunkedStreamingMode(64 * 1024)
                }
            }

            val total = if (size > 0) size else 0L
            onProgress?.invoke(transferId, safeName, 0L, total, false, null)

            var lastEmit = 0L
            val input = resolver.openInputStream(uri)
                ?: throw IllegalStateException("Could not open selected file")

            input.use { src ->
                conn.outputStream.use { dst ->
                    val buffer = ByteArray(128 * 1024)
                    while (true) {
                        val read = src.read(buffer)
                        if (read == -1) break
                        dst.write(buffer, 0, read)
                        transferred += read
                        val now = System.currentTimeMillis()
                        if (now - lastEmit > 160L) {
                            lastEmit = now
                            onProgress?.invoke(transferId, safeName, transferred, maxOf(total, transferred), false, null)
                        }
                    }
                    dst.flush()
                }
            }

            val code = conn.responseCode
            if (code !in 200..299) {
                val msg = "Upload HTTP $code"
                onProgress?.invoke(transferId, safeName, transferred, maxOf(total, transferred), true, msg)
                return false to msg
            }

            onProgress?.invoke(transferId, safeName, transferred, maxOf(total, transferred), true, null)
            true to safeName
        } catch (e: Exception) {
            val msg = e.message ?: "Upload failed"
            onProgress?.invoke(transferId, safeName, transferred, maxOf(size, transferred), true, msg)
            false to msg
        } finally {
            conn?.disconnect()
        }
    }

    /**
     * Streams a selected file from Phone -> Mac in AES-256-GCM encrypted 96 KB chunks
     * over the E2EE Relay when away on 5G (no Tailscale needed, up to 30 MB per file).
     */
    fun uploadUriOverRelay(
        context: Context,
        uri: Uri,
        onProgress: ((transferId: String, name: String, transferred: Long, total: Long, done: Boolean, error: String?) -> Unit)? = null
    ): Pair<Boolean, String> {
        val resolver = context.contentResolver
        var displayName = "phone_file_${System.currentTimeMillis()}"
        var size = -1L
        try {
            resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    val nIdx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (nIdx >= 0 && !c.isNull(nIdx)) displayName = c.getString(nIdx)
                    val sIdx = c.getColumnIndex(OpenableColumns.SIZE)
                    if (sIdx >= 0 && !c.isNull(sIdx)) size = c.getLong(sIdx)
                }
            }
        } catch (_: Exception) {
        }

        val maxRelayBytes = 30L * 1024L * 1024L
        if (size > maxRelayBytes) {
            return false to "File > 30 MB — use Wi-Fi or Tailscale for huge files"
        }

        val safeName = sanitizeName(displayName)
        val transferId = UUID.randomUUID().toString()
        val mime = resolver.getType(uri) ?: guessMimeType(safeName)
        val chunkSize = 96 * 1024
        var transferred = 0L

        return try {
            val input = resolver.openInputStream(uri)
                ?: throw IllegalStateException("Could not open selected file")
            val total = if (size > 0) size else 0L
            onProgress?.invoke(transferId, safeName, 0L, total, false, null)

            input.use { src ->
                val buf = ByteArray(chunkSize)
                var index = 0
                while (true) {
                    val read = src.read(buf)
                    if (read <= 0) {
                        com.ganesh.connect.net.ConnectSocketClient.send(
                            "phone_file_chunk",
                            mapOf(
                                "transferId" to transferId,
                                "name" to safeName,
                                "mimeType" to mime,
                                "size" to maxOf(total, transferred),
                                "index" to index,
                                "data" to "",
                                "done" to true
                            )
                        )
                        break
                    }
                    transferred += read
                    if (transferred > maxRelayBytes) {
                        throw IllegalStateException("File exceeds 30 MB relay limit")
                    }
                    val b64 = Base64.encodeToString(buf, 0, read, Base64.NO_WRAP)
                    com.ganesh.connect.net.ConnectSocketClient.send(
                        "phone_file_chunk",
                        mapOf(
                            "transferId" to transferId,
                            "name" to safeName,
                            "mimeType" to mime,
                            "size" to maxOf(total, transferred),
                            "index" to index,
                            "data" to b64,
                            "done" to false
                        )
                    )
                    onProgress?.invoke(transferId, safeName, transferred, maxOf(total, transferred), false, null)
                    index += 1
                    try { Thread.sleep(25L) } catch (_: InterruptedException) {}
                }
            }
            onProgress?.invoke(transferId, safeName, transferred, maxOf(total, transferred), true, null)
            true to safeName
        } catch (e: Exception) {
            val msg = e.message ?: "Relay upload failed"
            onProgress?.invoke(transferId, safeName, transferred, maxOf(size, transferred), true, msg)
            false to msg
        }
    }

    fun uploadPhotoToMac(
        context: Context,
        host: String,
        port: Int,
        token: String,
        idStr: String,
        onProgress: ((transferId: String, name: String, transferred: Long, total: Long, done: Boolean, error: String?) -> Unit)? = null
    ): Pair<Boolean, String> {
        val id = idStr.toLongOrNull() ?: return false to "Invalid photo ID"
        val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
        return uploadUriToMac(context, host, port, token, uri, null, onProgress)
    }

    fun uploadMediaItemToMac(
        context: Context,
        host: String,
        port: Int,
        token: String,
        source: String,
        idStr: String,
        onProgress: ((transferId: String, name: String, transferred: Long, total: Long, done: Boolean, error: String?) -> Unit)? = null
    ): Pair<Boolean, String> {
        val id = idStr.toLongOrNull() ?: return false to "Invalid file ID"
        val baseUri = when (source) {
            "videos" -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI
            "audio" -> MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
            "downloads" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                MediaStore.Downloads.EXTERNAL_CONTENT_URI
            } else {
                MediaStore.Files.getContentUri("external")
            }
            else -> MediaStore.Images.Media.EXTERNAL_CONTENT_URI
        }
        return uploadUriToMac(context, host, port, token, ContentUris.withAppendedId(baseUri, id), null, onProgress)
    }

    /**
     * Streams a real file path relative to internal storage directly to Mac over HTTP port 8767.
     */
    fun uploadStorageFileToMac(
        host: String,
        port: Int,
        token: String,
        relativePath: String,
        previewStreamId: String? = null,
        onProgress: ((transferId: String, name: String, transferred: Long, total: Long, done: Boolean, error: String?) -> Unit)? = null
    ): Pair<Boolean, String> {
        val root = Environment.getExternalStorageDirectory().canonicalFile
        val cleanRel = relativePath.trim().trimStart('/').replace("..", "")
        val file = File(root, cleanRel).canonicalFile
        if (!file.path.startsWith(root.path) || !file.exists() || !file.isFile) {
            return false to "File not found or inaccessible"
        }

        val safeName = sanitizeName(file.name)
        val size = file.length()
        val mime = guessMimeType(safeName)
        val transferId = previewStreamId ?: UUID.randomUUID().toString()
        var conn: HttpURLConnection? = null
        var transferred = 0L

        return try {
            val url = if (!previewStreamId.isNullOrBlank()) {
                URL("http://$host:$port/preview/$previewStreamId?size=$size")
            } else {
                val encodedName = URLEncoder.encode(safeName, "UTF-8")
                URL("http://$host:$port/upload?name=$encodedName&id=$transferId&size=$size")
            }
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "PUT"
                doOutput = true
                connectTimeout = 10_000
                readTimeout = 60_000
                setRequestProperty("X-DroidLink-Token", token)
                setRequestProperty("Content-Type", mime)
                setFixedLengthStreamingMode(size)
            }

            onProgress?.invoke(transferId, safeName, 0L, size, false, null)
            var lastEmit = 0L
            FileInputStream(file).use { src ->
                conn.outputStream.use { dst ->
                    val buffer = ByteArray(128 * 1024)
                    while (true) {
                        val read = src.read(buffer)
                        if (read == -1) break
                        dst.write(buffer, 0, read)
                        transferred += read
                        val now = System.currentTimeMillis()
                        if (now - lastEmit > 160L) {
                            lastEmit = now
                            onProgress?.invoke(transferId, safeName, transferred, size, false, null)
                        }
                    }
                    dst.flush()
                }
            }

            val code = conn.responseCode
            if (code !in 200..299) {
                val msg = "Upload HTTP $code"
                onProgress?.invoke(transferId, safeName, transferred, size, true, msg)
                return false to msg
            }

            onProgress?.invoke(transferId, safeName, transferred, size, true, null)
            true to safeName
        } catch (e: Exception) {
            val msg = e.message ?: "Upload failed"
            onProgress?.invoke(transferId, safeName, transferred, size, true, msg)
            false to msg
        } finally {
            conn?.disconnect()
        }
    }

    fun uploadMediaItemPreviewToMac(
        context: Context,
        host: String,
        port: Int,
        token: String,
        source: String,
        idStr: String,
        streamId: String,
        onProgress: ((transferId: String, name: String, transferred: Long, total: Long, done: Boolean, error: String?) -> Unit)? = null
    ): Pair<Boolean, String> {
        val id = idStr.toLongOrNull() ?: return false to "Invalid file ID"
        val baseUri = when (source) {
            "videos" -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI
            "audio" -> MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
            "downloads" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                MediaStore.Downloads.EXTERNAL_CONTENT_URI
            } else {
                MediaStore.Files.getContentUri("external")
            }
            else -> MediaStore.Images.Media.EXTERNAL_CONTENT_URI
        }
        val uri = ContentUris.withAppendedId(baseUri, id)
        val resolver = context.contentResolver
        var displayName = "video_$id.mp4"
        var size = -1L
        try {
            resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    val nIdx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (nIdx >= 0 && !c.isNull(nIdx)) displayName = c.getString(nIdx)
                    val sIdx = c.getColumnIndex(OpenableColumns.SIZE)
                    if (sIdx >= 0 && !c.isNull(sIdx)) size = c.getLong(sIdx)
                }
            }
        } catch (_: Exception) {
        }
        val safeName = sanitizeName(displayName)
        val mime = resolver.getType(uri) ?: guessMimeType(safeName)
        var conn: HttpURLConnection? = null
        var transferred = 0L

        return try {
            val sizeParam = if (size > 0) size else 0L
            val url = URL("http://$host:$port/preview/$streamId?size=$sizeParam")
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "PUT"
                doOutput = true
                connectTimeout = 10_000
                readTimeout = 60_000
                setRequestProperty("X-DroidLink-Token", token)
                setRequestProperty("Content-Type", mime)
                if (size > 0) setFixedLengthStreamingMode(size) else setChunkedStreamingMode(64 * 1024)
            }

            onProgress?.invoke(streamId, safeName, 0L, sizeParam, false, null)
            var lastEmit = 0L
            val input = resolver.openInputStream(uri) ?: throw IllegalStateException("Could not open video")
            input.use { src ->
                conn.outputStream.use { dst ->
                    val buffer = ByteArray(128 * 1024)
                    while (true) {
                        val read = src.read(buffer)
                        if (read == -1) break
                        dst.write(buffer, 0, read)
                        transferred += read
                        val now = System.currentTimeMillis()
                        if (now - lastEmit > 160L) {
                            lastEmit = now
                            onProgress?.invoke(streamId, safeName, transferred, maxOf(sizeParam, transferred), false, null)
                        }
                    }
                    dst.flush()
                }
            }
            val code = conn.responseCode
            if (code !in 200..299) {
                val msg = "Preview HTTP $code"
                onProgress?.invoke(streamId, safeName, transferred, maxOf(sizeParam, transferred), true, msg)
                return false to msg
            }
            onProgress?.invoke(streamId, safeName, transferred, maxOf(sizeParam, transferred), true, null)
            true to safeName
        } catch (e: Exception) {
            val msg = e.message ?: "Preview failed"
            onProgress?.invoke(streamId, safeName, transferred, maxOf(size, transferred), true, msg)
            false to msg
        } finally {
            conn?.disconnect()
        }
    }

    private fun formatSize(bytes: Long): String {
        return when {
            bytes >= 1024L * 1024L * 1024L -> String.format("%.2f GB", bytes / (1024.0 * 1024.0 * 1024.0))
            bytes >= 1024L * 1024L -> String.format("%.1f MB", bytes / (1024.0 * 1024.0))
            else -> "${maxOf(1L, bytes / 1024L)} KB"
        }
    }

    private fun postFileReceivedNotification(context: Context, name: String, sizeBytes: Long) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
            FILE_CHANNEL_ID,
            "DroidLink Received Files",
            NotificationManager.IMPORTANCE_DEFAULT
        )
        nm.createNotificationChannel(channel)
        val notif = NotificationCompat.Builder(context, FILE_CHANNEL_ID)
            .setContentTitle("Received from Mac")
            .setContentText("$name (${formatSize(sizeBytes)}) saved to Downloads/DroidLink")
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setAutoCancel(true)
            .build()
        nm.notify((System.currentTimeMillis() and 0x7FFF).toInt() + 4000, notif)
    }
}
