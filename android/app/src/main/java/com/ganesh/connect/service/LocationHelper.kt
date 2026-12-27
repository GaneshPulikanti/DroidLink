package com.ganesh.connect.service

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.atomic.AtomicBoolean

data class DeviceCoords(
    val lat: Double,
    val lng: Double,
    val accuracy: Float,
    val provider: String,
    val timestamp: Long,
    val label: String = ""
)

/**
 * Local-only GPS / network location helper (zero Google Play Services required).
 * Works even with the phone screen OFF when Background Location is granted.
 */
object LocationHelper {
    private const val PREFS = "droidlink_location"
    private val mainHandler = Handler(Looper.getMainLooper())
    private val macListeners = CopyOnWriteArraySet<(DeviceCoords?) -> Unit>()

    @Volatile
    var lastMacLocation: DeviceCoords? = null
        private set

    fun addMacLocationListener(context: Context, listener: (DeviceCoords?) -> Unit) {
        if (lastMacLocation == null) lastMacLocation = loadCoords(context, "mac")
        macListeners.add(listener)
        mainHandler.post { listener(lastMacLocation) }
    }

    fun removeMacLocationListener(listener: (DeviceCoords?) -> Unit) {
        macListeners.remove(listener)
    }

    fun hasForegroundLocation(context: Context): Boolean {
        val fine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val coarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        return fine || coarse
    }

    fun hasBackgroundLocation(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED
        } else {
            hasForegroundLocation(context)
        }
    }

    fun saveMacLocation(context: Context, coords: DeviceCoords) {
        lastMacLocation = coords
        saveCoords(context, "mac", coords)
        mainHandler.post {
            macListeners.forEach { it(coords) }
        }
    }

    fun loadLastPhoneLocation(context: Context): DeviceCoords? = loadCoords(context, "phone")

    fun loadLastMacLocation(context: Context): DeviceCoords? {
        if (lastMacLocation == null) lastMacLocation = loadCoords(context, "mac")
        return lastMacLocation
    }

    private fun saveCoords(context: Context, prefix: String, c: DeviceCoords) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("${prefix}_lat", c.lat.toString())
            .putString("${prefix}_lng", c.lng.toString())
            .putFloat("${prefix}_acc", c.accuracy)
            .putString("${prefix}_prov", c.provider)
            .putLong("${prefix}_ts", c.timestamp)
            .putString("${prefix}_label", c.label)
            .apply()
    }

    private fun loadCoords(context: Context, prefix: String): DeviceCoords? {
        val sp = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val lat = sp.getString("${prefix}_lat", null)?.toDoubleOrNull() ?: return null
        val lng = sp.getString("${prefix}_lng", null)?.toDoubleOrNull() ?: return null
        return DeviceCoords(
            lat = lat,
            lng = lng,
            accuracy = sp.getFloat("${prefix}_acc", 0f),
            provider = sp.getString("${prefix}_prov", "saved").orEmpty(),
            timestamp = sp.getLong("${prefix}_ts", 0L),
            label = sp.getString("${prefix}_label", "").orEmpty()
        )
    }

    private fun toMap(c: DeviceCoords): Map<String, Any> = mapOf(
        "permissionGranted" to true,
        "lat" to c.lat,
        "lng" to c.lng,
        "accuracy" to c.accuracy,
        "provider" to c.provider,
        "timestamp" to c.timestamp
    )

    @SuppressLint("MissingPermission")
    fun fetchPhoneLocation(context: Context, onResult: (Map<String, Any>) -> Unit) {
        if (!hasForegroundLocation(context)) {
            onResult(
                mapOf(
                    "permissionGranted" to false,
                    "error" to "Location permission not granted on phone"
                )
            )
            return
        }

        val lm = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
        val systemLocationOn = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            try { lm.isLocationEnabled } catch (_: Exception) { true }
        } else {
            try {
                lm.isProviderEnabled(LocationManager.GPS_PROVIDER) ||
                    lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
            } catch (_: Exception) {
                true
            }
        }
        if (!systemLocationOn) {
            val saved = loadCoords(context, "phone")
            val payload = if (saved != null) {
                toMap(saved) + mapOf(
                    "stale" to true,
                    "locationServicesOff" to true,
                    "error" to "Phone Location (GPS) switch is OFF — turn ON Location in Quick Settings."
                )
            } else {
                mapOf(
                    "permissionGranted" to true,
                    "locationServicesOff" to true,
                    "error" to "Phone Location (GPS) switch is OFF — turn ON Location in Quick Settings."
                )
            }
            onResult(payload)
            return
        }

        val providers = listOf(
            LocationManager.GPS_PROVIDER,
            LocationManager.NETWORK_PROVIDER,
            LocationManager.PASSIVE_PROVIDER
        )

        var bestLast: Location? = null
        for (p in providers) {
            val loc = try {
                lm.getLastKnownLocation(p)
            } catch (_: Exception) {
                null
            } ?: continue
            if (bestLast == null) {
                bestLast = loc
            } else {
                val ageDiff = loc.time - bestLast!!.time
                val newer = ageDiff > 2 * 60 * 1000L
                val moreAccurate = ageDiff > -2 * 60 * 1000L && loc.accuracy < bestLast!!.accuracy
                if (newer || moreAccurate) bestLast = loc
            }
        }

        val finished = AtomicBoolean(false)
        val finishWith: (Location?) -> Unit = { loc ->
            if (finished.compareAndSet(false, true)) {
                if (loc != null) {
                    val coords = DeviceCoords(
                        lat = loc.latitude,
                        lng = loc.longitude,
                        accuracy = loc.accuracy,
                        provider = loc.provider ?: "gps",
                        timestamp = if (loc.time > 0) loc.time else System.currentTimeMillis()
                    )
                    saveCoords(context, "phone", coords)
                    onResult(toMap(coords))
                } else {
                    val saved = loadCoords(context, "phone")
                    if (saved != null) {
                        onResult(toMap(saved) + mapOf("stale" to true))
                    } else {
                        onResult(
                            mapOf(
                                "permissionGranted" to true,
                                "error" to "No GPS fix yet — make sure phone Location is turned ON"
                            )
                        )
                    }
                }
            }
        }

        // Fast return if we already have a very fresh (< 45s) accurate (< 50m) fix
        if (bestLast != null &&
            System.currentTimeMillis() - bestLast!!.time < 45_000L &&
            bestLast!!.accuracy <= 50f
        ) {
            finishWith(bestLast)
            return
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val activeProvider = when {
                try { lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER) } catch (_: Exception) { false } ->
                    LocationManager.NETWORK_PROVIDER
                try { lm.isProviderEnabled(LocationManager.GPS_PROVIDER) } catch (_: Exception) { false } ->
                    LocationManager.GPS_PROVIDER
                else -> null
            }

            if (activeProvider == null) {
                finishWith(bestLast)
                return
            }

            val signal = CancellationSignal()
            mainHandler.postDelayed({
                if (!finished.get()) {
                    try { signal.cancel() } catch (_: Exception) {}
                    finishWith(bestLast)
                }
            }, 8_000L)

            try {
                lm.getCurrentLocation(
                    activeProvider,
                    signal,
                    context.mainExecutor
                ) { fresh ->
                    finishWith(fresh ?: bestLast)
                }
            } catch (_: Exception) {
                finishWith(bestLast)
            }
        } else {
            finishWith(bestLast)
        }
    }
}
