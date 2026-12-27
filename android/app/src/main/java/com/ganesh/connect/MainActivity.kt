package com.ganesh.connect

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import android.widget.MediaController
import android.widget.VideoView
import androidx.compose.foundation.Image
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.ganesh.connect.data.PairingConfig
import com.ganesh.connect.data.PairingStore
import com.ganesh.connect.data.Protocol
import com.ganesh.connect.data.QrImageDecoder
import com.ganesh.connect.net.ConnectSocketClient
import com.ganesh.connect.net.DiscoveredMac
import com.ganesh.connect.net.LanDiscovery
import com.ganesh.connect.service.ConnectForegroundService
import com.ganesh.connect.service.DeviceCoords
import com.ganesh.connect.service.LocationHelper
import com.ganesh.connect.service.MediaAndFileHelper
import com.ganesh.connect.service.RemoteControlAccessibilityService
import com.ganesh.connect.service.ScreenMirrorService
import com.ganesh.connect.ui.DroidLinkSplashOverlay
import com.ganesh.connect.ui.FoxInk
import com.ganesh.connect.ui.FoxMascot
import com.ganesh.connect.ui.FoxOrange
import com.ganesh.connect.ui.FoxSpeechBubble
import com.ganesh.connect.ui.PastelCream
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private val LavenderTop = Color(0xFFCBB6F8)
private val LavenderMid = Color(0xFFE7D6F9)
private val PeachLow = Color(0xFFFCE0C8)
private val PeachBottom = Color(0xFFF8D1B5)
private val SoftGreenCheck = Color(0xFFA7D7B8)
private val HollowLavender = Color(0xFFCBC0E8)
private val NavActiveBg = Color(0xFF564B68)
private val NavInactive = Color(0xFFD9CEE8)
private val SubtleText = Color(0xFF6B607B)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        // Must run before super.onCreate() so the native peach splash replaces any blank flash
        installSplashScreen()
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        WindowInsetsControllerCompat(window, window.decorView).isAppearanceLightStatusBars = true
        WindowInsetsControllerCompat(window, window.decorView).isAppearanceLightNavigationBars = true
        val store = PairingStore(this)
        val showInitialSplash = savedInstanceState == null

        // Auto-reconnect in the background whenever pairing config is already saved
        if (savedInstanceState == null && store.load() != null && !ConnectSocketClient.isConnected) {
            ConnectForegroundService.start(this)
        }

        setContent {
            var showSplash by remember { mutableStateOf(showInitialSplash) }
            MaterialTheme(
                colorScheme = lightColorScheme(
                    primary = FoxOrange,
                    onPrimary = Color.White,
                    background = PeachLow,
                    surface = PastelCream,
                    onSurface = FoxInk
                )
            ) {
                Box(modifier = Modifier.fillMaxSize()) {
                    ConnectFoxApp(
                        store = store,
                        onStartBridge = { ConnectForegroundService.start(this@MainActivity) },
                        onStopBridge = { ConnectForegroundService.stop(this@MainActivity) },
                        onOpenNotifAccess = {
                            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
                        },
                        onIgnoreBattery = {
                            val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                                data = Uri.parse("package:$packageName")
                            }
                            startActivity(intent)
                        }
                    )
                    DroidLinkSplashOverlay(
                        visible = showSplash,
                        onFinished = { showSplash = false }
                    )
                }
            }
        }
    }
}

private fun isNotifListenerEnabled(context: Context): Boolean {
    val flat = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners") ?: return false
    return flat.contains(context.packageName)
}

private fun isBatteryUnrestricted(context: Context): Boolean {
    val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
    return pm.isIgnoringBatteryOptimizations(context.packageName)
}

private fun areCorePermissionsGranted(context: Context): Boolean {
    val required = listOf(
        Manifest.permission.READ_SMS,
        Manifest.permission.RECEIVE_SMS,
        Manifest.permission.SEND_SMS,
        Manifest.permission.READ_PHONE_STATE,
        Manifest.permission.READ_CALL_LOG,
        Manifest.permission.CALL_PHONE,
        Manifest.permission.CAMERA
    )
    return required.all {
        ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED
    }
}

@Composable
private fun ConnectFoxApp(
    store: PairingStore,
    onStartBridge: () -> Unit,
    onStopBridge: () -> Unit,
    onOpenNotifAccess: () -> Unit,
    onIgnoreBattery: () -> Unit
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    val saved = remember { store.load() }
    var host by remember { mutableStateOf(saved?.host ?: "") }
    var port by remember { mutableStateOf(saved?.port?.toString() ?: "8765") }
    var token by remember { mutableStateOf(saved?.token ?: "") }
    var desktopName by remember { mutableStateOf(saved?.name ?: "Mac") }
    var phoneName by remember { mutableStateOf(store.loadDeviceName()) }

    LaunchedEffect(Unit) {
        ConnectSocketClient.customDeviceName = phoneName
    }

    var status by remember { mutableStateOf(ConnectSocketClient.statusText) }
    var connected by remember { mutableStateOf(ConnectSocketClient.isConnected) }
    var activeTab by remember { mutableIntStateOf(0) } // 0 = Home, 1 = Mac Files, 2 = Setup, 3 = Link
    var feedback by remember { mutableStateOf("") }

    // Remote Mac Files Browser state (works over Wi-Fi LAN & E2EE Render Relay on 5G!)
    var macPath by remember { mutableStateOf("") }
    var macParentPath by remember { mutableStateOf("") }
    var macShortcuts by remember { mutableStateOf(listOf("Desktop", "Documents", "Downloads", "Pictures")) }
    var macFileList by remember { mutableStateOf<List<MacEntry>>(emptyList()) }
    var macFilesLoading by remember { mutableStateOf(false) }
    var macFilesError by remember { mutableStateOf("") }
    var macBatteryText by remember { mutableStateOf("") }
    var macDownloadText by remember { mutableStateOf("") }
    var macSearchQuery by remember { mutableStateOf("") }
    var macPreviewItem by remember { mutableStateOf<MacEntry?>(null) }
    var macPreviewBitmap by remember { mutableStateOf<Bitmap?>(null) }
    var macPreviewVideoUrl by remember { mutableStateOf<String?>(null) }
    var macPreviewLoading by remember { mutableStateOf(false) }
    var macPreviewError by remember { mutableStateOf("") }

    var corePermsOk by remember { mutableStateOf(areCorePermissionsGranted(context)) }
    var notifAccessOk by remember { mutableStateOf(isNotifListenerEnabled(context)) }
    var batteryOk by remember { mutableStateOf(isBatteryUnrestricted(context)) }
    var allFilesOk by remember { mutableStateOf(MediaAndFileHelper.hasAllFilesPermission(context)) }
    var locationOk by remember { mutableStateOf(LocationHelper.hasForegroundLocation(context)) }
    var bgLocationOk by remember { mutableStateOf(LocationHelper.hasBackgroundLocation(context)) }
    var macCoords by remember { mutableStateOf<DeviceCoords?>(LocationHelper.loadLastMacLocation(context)) }
    var touchControlOk by remember { mutableStateOf(RemoteControlAccessibilityService.isEnabled(context)) }
    var mirrorActive by remember { mutableStateOf(ScreenMirrorService.isRunning) }

    val scope = rememberCoroutineScope()
    var discoveredMacs by remember { mutableStateOf<List<DiscoveredMac>>(emptyList()) }
    var scanningLan by remember { mutableStateOf(false) }

    val runLanScan: () -> Unit = {
        if (!scanningLan) {
            scanningLan = true
            scope.launch {
                val found = withContext(Dispatchers.IO) { LanDiscovery.discover(1200) }
                discoveredMacs = found
                scanningLan = false

                // If our already-paired Mac moved to a new Wi-Fi IP, silently update & reconnect!
                val current = store.load()
                if (current != null && !ConnectSocketClient.isConnected) {
                    val match = found.firstOrNull { it.name.equals(current.name, ignoreCase = true) }
                    if (match != null && match.host != current.host) {
                        val updated = current.copy(
                            host = match.host,
                            port = match.port,
                            altHosts = (listOf(current.host) + current.altHosts + match.altHosts)
                                .map { it.trim() }
                                .filter { it.isNotBlank() && it != match.host }
                                .distinct()
                        )
                        host = updated.host
                        port = updated.port.toString()
                        store.save(updated)
                        onStartBridge()
                        feedback = "Found ${match.name} on Wi-Fi — reconnecting!"
                    }
                }
            }
        }
    }

    LaunchedEffect(connected) {
        if (!connected) {
            runLanScan()
        }
    }

    // Refresh live checkmarks whenever the user returns from Settings
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                corePermsOk = areCorePermissionsGranted(context)
                notifAccessOk = isNotifListenerEnabled(context)
                batteryOk = isBatteryUnrestricted(context)
                allFilesOk = MediaAndFileHelper.hasAllFilesPermission(context)
                locationOk = LocationHelper.hasForegroundLocation(context)
                bgLocationOk = LocationHelper.hasBackgroundLocation(context)
                touchControlOk = RemoteControlAccessibilityService.isEnabled(context)
                mirrorActive = ScreenMirrorService.isRunning
                connected = ConnectSocketClient.isConnected
                status = ConnectSocketClient.statusText
                store.load()?.name?.let { desktopName = it }
                phoneName = store.loadDeviceName()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    DisposableEffect(Unit) {
        val listener: (Boolean) -> Unit = { active -> mirrorActive = active }
        ScreenMirrorService.addStateListener(listener)
        onDispose { ScreenMirrorService.removeStateListener(listener) }
    }

    DisposableEffect(Unit) {
        val locListener: (DeviceCoords?) -> Unit = { coords -> macCoords = coords }
        LocationHelper.addMacLocationListener(context, locListener)
        onDispose { LocationHelper.removeMacLocationListener(locListener) }
    }

    DisposableEffect(Unit) {
        val macListener: (String, com.google.gson.JsonObject) -> Unit = { type, p ->
            when (type) {
                "mac_files_list" -> {
                    macFilesLoading = false
                    macPath = p.get("path")?.asString.orEmpty()
                    macParentPath = p.get("parentPath")?.asString.orEmpty()
                    macFilesError = p.get("error")?.asString.orEmpty()
                    if (p.has("shortcuts") && p.get("shortcuts").isJsonArray) {
                        macShortcuts = p.getAsJsonArray("shortcuts").map { it.asString }
                    }
                    macFileList = if (p.has("entries") && p.get("entries").isJsonArray) {
                        p.getAsJsonArray("entries").map { el ->
                            val o = el.asJsonObject
                            MacEntry(
                                name = o.get("name")?.asString.orEmpty(),
                                path = o.get("path")?.asString.orEmpty(),
                                isDir = o.get("isDir")?.asBoolean ?: false,
                                size = if (o.has("size")) o.get("size").asLong else 0L
                            )
                        }
                    } else emptyList()
                }
                "mac_status" -> {
                    val b = if (p.has("batteryLevel")) p.get("batteryLevel").asInt else -1
                    val ch = p.get("charging")?.asBoolean ?: false
                    val awake = p.get("awake")?.asBoolean ?: false
                    macBatteryText = buildString {
                        if (b >= 0) append("$b%${if (ch) " ⚡" else ""}")
                        if (awake) {
                            if (isNotEmpty()) append(" · ")
                            append("Awake Mode ON")
                        }
                    }
                }
                "mac_clipboard" -> {
                    val txt = p.get("text")?.asString.orEmpty()
                    macDownloadText = if (txt.isNotBlank()) "Copied Mac clipboard to phone!" else "Mac clipboard is empty."
                }
                "mac_file_error" -> {
                    macDownloadText = p.get("error")?.asString ?: "Could not download file"
                }
                "mac_image_preview" -> {
                    macPreviewLoading = false
                    val ok = p.get("ok")?.asBoolean ?: false
                    if (!ok) {
                        macPreviewError = p.get("error")?.asString ?: "Preview unavailable"
                    } else {
                        val b64 = p.get("data")?.asString.orEmpty()
                        try {
                            val bytes = Base64.decode(b64, Base64.DEFAULT)
                            val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                            macPreviewBitmap = bmp
                            macPreviewError = if (bmp == null) "Could not decode image" else ""
                        } catch (_: Exception) {
                            macPreviewError = "Could not decode image"
                        }
                    }
                }
                "mac_video_preview" -> {
                    macPreviewLoading = false
                    val ok = p.get("ok")?.asBoolean ?: false
                    if (!ok) {
                        macPreviewError = p.get("error")?.asString ?: "Video preview unavailable"
                    } else {
                        val id = p.get("transferId")?.asString.orEmpty()
                        val vPort = if (p.has("port")) p.get("port").asInt else 8767
                        val hostStr = ConnectSocketClient.connectedHost.ifBlank { store.load()?.host.orEmpty() }
                        macPreviewVideoUrl = if (id.isNotBlank() && hostStr.isNotBlank()) {
                            "http://$hostStr:$vPort/download/$id"
                        } else {
                            null
                        }
                    }
                }
                "mac_file_progress" -> {
                    val name = p.get("name")?.asString.orEmpty()
                    val rec = if (p.has("received")) p.get("received").asLong else 0L
                    val tot = if (p.has("total")) p.get("total").asLong else 0L
                    val done = p.get("done")?.asBoolean ?: false
                    val err = p.get("error")?.asString
                    macDownloadText = when {
                        !err.isNullOrBlank() -> "Failed: $err"
                        done -> "Saved $name to Downloads/DroidLink!"
                        tot > 0 -> "Downloading $name (${(rec * 100 / tot).coerceIn(0, 99)}%)..."
                        else -> "Downloading $name..."
                    }
                }
            }
        }
        ConnectSocketClient.addMacEventListener(macListener)
        onDispose { ConnectSocketClient.removeMacEventListener(macListener) }
    }

    LaunchedEffect(activeTab, connected) {
        if (activeTab == 1 && connected) {
            macFilesLoading = true
            ConnectSocketClient.send("mac_files_list_req", mapOf("path" to macPath))
            ConnectSocketClient.send("mac_status_req", emptyMap<String, Any>())
        }
    }

    var pairCodeInput by remember { mutableStateOf("") }
    var pairingByCode by remember { mutableStateOf(false) }

    DisposableEffect(Unit) {
        val listener: (Boolean, String) -> Unit = { isConn, txt ->
            connected = isConn
            status = txt
            if (isConn && feedback.startsWith("Linking", ignoreCase = true)) {
                feedback = ""
            }
            if (isConn && feedback.startsWith("Connecting", ignoreCase = true)) {
                feedback = ""
            }
        }
        val nameListener: (String) -> Unit = { newName -> desktopName = newName }
        ConnectSocketClient.addStatusListener(listener)
        ConnectSocketClient.addDesktopNameListener(nameListener)
        onDispose {
            ConnectSocketClient.removeStatusListener(listener)
            ConnectSocketClient.removeDesktopNameListener(nameListener)
        }
    }

    val permissionsToRequest = remember {
        buildList {
            add(Manifest.permission.READ_SMS)
            add(Manifest.permission.RECEIVE_SMS)
            add(Manifest.permission.SEND_SMS)
            add(Manifest.permission.READ_CONTACTS)
            add(Manifest.permission.READ_PHONE_STATE)
            add(Manifest.permission.READ_CALL_LOG)
            add(Manifest.permission.CALL_PHONE)
            add(Manifest.permission.ANSWER_PHONE_CALLS)
            add(Manifest.permission.CAMERA)
            add(Manifest.permission.RECORD_AUDIO)
            add(Manifest.permission.ACCESS_FINE_LOCATION)
            add(Manifest.permission.ACCESS_COARSE_LOCATION)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                add(Manifest.permission.POST_NOTIFICATIONS)
                add(Manifest.permission.READ_MEDIA_IMAGES)
                add(Manifest.permission.READ_MEDIA_VIDEO)
                add(Manifest.permission.READ_MEDIA_AUDIO)
            } else {
                add(Manifest.permission.READ_EXTERNAL_STORAGE)
            }
        }.toTypedArray()
    }

    val permLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        corePermsOk = areCorePermissionsGranted(context)
        locationOk = LocationHelper.hasForegroundLocation(context)
        bgLocationOk = LocationHelper.hasBackgroundLocation(context)
        val denied = results.count { !it.value }
        feedback = if (denied == 0) "All permissions granted!" else "$denied permission(s) still needed."
    }

    val bgLocationLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        bgLocationOk = granted
        feedback = if (granted) "Background location enabled!" else "You can enable 'Allow all the time' in App Info → Permissions."
    }

    val handlePairingQr: (String) -> Unit = { raw ->
        try {
            val cfg = Protocol.gson.fromJson(raw, PairingConfig::class.java)
            if (cfg.host.isNotBlank() && cfg.token.isNotBlank()) {
                host = cfg.host
                port = cfg.port.toString()
                token = cfg.token
                desktopName = cfg.name
                store.save(cfg)
                ConnectSocketClient.connect(cfg, force = true)
                onStartBridge()
                feedback = "Linking to ${cfg.name}..."
                activeTab = 0
            } else {
                feedback = "That QR code isn't a DroidLink pairing code."
            }
        } catch (_: Exception) {
            feedback = "Could not read that QR code."
        }
    }

    val qrLauncher = rememberLauncherForActivityResult(ScanContract()) { result ->
        val raw = result.contents ?: return@rememberLauncherForActivityResult
        handlePairingQr(raw)
    }

    val uploadQrLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            val decoded = withContext(Dispatchers.IO) {
                QrImageDecoder.decodeFromUri(context, uri)
            }
            if (!decoded.isNullOrBlank()) {
                handlePairingQr(decoded)
            } else {
                feedback = "No QR code found in that image."
            }
        }
    }

    val openQrScanner = {
        qrLauncher.launch(
            ScanOptions()
                .setCaptureActivity(PortraitScanActivity::class.java)
                .setOrientationLocked(true)
                .setPrompt("Scan the QR code in DroidLink on your Mac")
                .setBeepEnabled(false)
        )
    }

    val sendFilesLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments()
    ) { uris ->
        if (uris.isEmpty()) return@rememberLauncherForActivityResult
        val savedCfg = store.load()
        val targetHost = ConnectSocketClient.connectedHost.ifBlank { savedCfg?.host.orEmpty() }
        val targetToken = ConnectSocketClient.currentConfig()?.token ?: savedCfg?.token.orEmpty()
        val viaRelay = ConnectSocketClient.isUsingRelay()
        if (!viaRelay && (targetHost.isBlank() || targetToken.isBlank())) {
            feedback = "Connect to your Mac first before sending files."
            return@rememberLauncherForActivityResult
        }
        feedback = "Sending ${uris.size} file(s)..."
        scope.launch(Dispatchers.IO) {
            var okCount = 0
            var lastErr: String? = null
            for (uri in uris) {
                val progressCb: (String, String, Long, Long, Boolean, String?) -> Unit = { transferId, name, transferred, total, done, err ->
                    ConnectSocketClient.send(
                        "file_progress",
                        buildMap {
                            put("transferId", transferId)
                            put("name", name)
                            put("direction", "to_mac")
                            put("transferred", transferred)
                            put("total", total)
                            put("done", done)
                            if (err != null) put("error", err)
                        }
                    )
                }
                val (ok, msg) = if (viaRelay) {
                    MediaAndFileHelper.uploadUriOverRelay(context, uri, progressCb)
                } else {
                    MediaAndFileHelper.uploadUriToMac(
                        context = context,
                        host = targetHost,
                        port = 8767,
                        token = targetToken,
                        uri = uri,
                        onProgress = progressCb
                    )
                }
                if (ok) okCount += 1 else lastErr = msg
            }
            withContext(Dispatchers.Main) {
                feedback = if (okCount == uris.size) {
                    "Sent $okCount file(s) to Mac Downloads/DroidLink!"
                } else {
                    "Sent $okCount/${uris.size} file(s). ${lastErr ?: ""}".trim()
                }
            }
        }
    }

    val isConnecting = !connected && (
        status.startsWith("Connecting", ignoreCase = true) ||
            status.startsWith("Retrying", ignoreCase = true)
        )
    val bubbleText = when {
        connected -> "Connected to $desktopName!"
        isConnecting -> "Linking to your Mac…"
        else -> "Scan to connect!"
    }

    val gradient = Brush.verticalGradient(
        colors = listOf(LavenderTop, LavenderMid, PeachLow, PeachBottom)
    )

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(gradient)
            .statusBarsPadding()
    ) {
        if (macPreviewItem != null) {
            val preview = macPreviewItem!!
            val closePreview = {
                macPreviewItem = null
                macPreviewBitmap = null
                macPreviewVideoUrl = null
                macPreviewError = ""
            }
            Dialog(onDismissRequest = closePreview) {
                PastelCard {
                    Text(preview.name, color = FoxInk, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                    Text(formatMacBytes(preview.size), color = SubtleText, fontSize = 11.5.sp, modifier = Modifier.padding(bottom = 10.dp))
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(290.dp)
                            .clip(RoundedCornerShape(16.dp))
                            .background(Color(0xFF17121E))
                    ) {
                        val bmp = macPreviewBitmap
                        val vUrl = macPreviewVideoUrl
                        when {
                            vUrl != null -> {
                                val tok = ConnectSocketClient.currentConfig()?.token ?: store.load()?.token.orEmpty()
                                AndroidView(
                                    factory = { ctx ->
                                        VideoView(ctx).apply {
                                            val mc = MediaController(ctx)
                                            mc.setAnchorView(this)
                                            setMediaController(mc)
                                            setVideoURI(Uri.parse(vUrl), mapOf("X-DroidLink-Token" to tok))
                                            setOnPreparedListener { mp ->
                                                mp.isLooping = false
                                                start()
                                            }
                                            setOnErrorListener { _, _, _ ->
                                                macPreviewError = "Could not play this video format — tap Save to Phone."
                                                macPreviewVideoUrl = null
                                                true
                                            }
                                        }
                                    },
                                    modifier = Modifier.fillMaxSize()
                                )
                            }
                            bmp != null -> Image(
                                bitmap = bmp.asImageBitmap(),
                                contentDescription = preview.name,
                                contentScale = ContentScale.Fit,
                                modifier = Modifier.fillMaxSize()
                            )
                            macPreviewLoading -> Text("Loading preview...", color = Color.White, fontSize = 13.sp)
                            else -> Text(macPreviewError.ifBlank { "Preview unavailable" }, color = Color(0xFFFECACA), fontSize = 12.5.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(16.dp))
                        }
                    }
                    Spacer(modifier = Modifier.height(12.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        Button(
                            onClick = {
                                macDownloadText = "Requesting ${preview.name}..."
                                ConnectSocketClient.send("mac_file_get_req", mapOf("path" to preview.path))
                                closePreview()
                            },
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = FoxOrange, contentColor = Color.White),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text("Save to Phone", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                        }
                        OutlinedButton(
                            onClick = closePreview,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text("Close", color = FoxInk, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                        }
                    }
                }
            }
        }
        Column(modifier = Modifier.fillMaxSize()) {
            // Scrollable main content
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 22.dp, vertical = 14.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                if (activeTab == 0) {
                    Spacer(modifier = Modifier.height(2.dp))

                    // Speech bubble + cute animated Fox mascot (matches reference!)
                    FoxSpeechBubble(
                        text = bubbleText,
                        onClick = openQrScanner
                    )
                    FoxMascot(
                        connected = connected,
                        isConnecting = isConnecting,
                        onClick = openQrScanner
                    )

                    Spacer(modifier = Modifier.height(6.dp))

                    // Cozy Scan CTA button
                    Button(
                        onClick = openQrScanner,
                        shape = RoundedCornerShape(20.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = FoxOrange,
                            contentColor = Color.White
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp)
                            .shadow(
                                elevation = 8.dp,
                                shape = RoundedCornerShape(20.dp),
                                spotColor = Color(0x40D96B30)
                            )
                    ) {
                        Text(
                            text = if (connected) "Scan Another Mac QR" else "Scan Mac QR Code",
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }

                    Spacer(modifier = Modifier.height(8.dp))

                    // Upload saved/received QR screenshot when camera isn't handy
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(42.dp)
                            .clip(RoundedCornerShape(16.dp))
                            .background(PastelCream.copy(alpha = 0.82f))
                            .border(1.dp, Color.White, RoundedCornerShape(16.dp))
                            .clickable { uploadQrLauncher.launch("image/*") }
                    ) {
                        Text(
                            text = "Upload QR Image",
                            color = FoxInk,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }

                    Spacer(modifier = Modifier.height(10.dp))

                    // Quick 6-digit Pair Code card (works over same Wi-Fi or mobile data)
                    PastelCard {
                        Text(
                            text = "OR ENTER 6-DIGIT CODE",
                            color = FoxInk,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.ExtraBold,
                            letterSpacing = 0.8.sp
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            OutlinedTextField(
                                value = pairCodeInput,
                                onValueChange = { raw ->
                                    pairCodeInput = raw.filter { it.isDigit() }.take(6)
                                },
                                placeholder = { Text("482917", color = SubtleText) },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                shape = RoundedCornerShape(14.dp),
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedBorderColor = FoxOrange,
                                    unfocusedBorderColor = HollowLavender,
                                    focusedContainerColor = Color.White,
                                    unfocusedContainerColor = Color.White,
                                    focusedTextColor = FoxInk,
                                    unfocusedTextColor = FoxInk
                                ),
                                modifier = Modifier.weight(1f)
                            )
                            Button(
                                onClick = {
                                    val code = pairCodeInput.trim()
                                    if (code.length != 6) {
                                        feedback = "Enter the 6-digit code shown on your Mac."
                                        return@Button
                                    }
                                    pairingByCode = true
                                    feedback = "Connecting with code $code..."
                                    ConnectSocketClient.claimByPairCode(
                                        rawCode = code,
                                        preferredRelayUrl = store.load()?.relayUrl.orEmpty(),
                                        onApproved = { cfg, viaRelay ->
                                            pairingByCode = false
                                            pairCodeInput = ""
                                            host = cfg.host
                                            port = cfg.port.toString()
                                            token = cfg.token
                                            desktopName = cfg.name
                                            store.save(cfg)
                                            // Connect immediately via Relay when paired away from home Wi-Fi!
                                            ConnectSocketClient.connect(cfg, force = true, preferRelay = viaRelay)
                                            onStartBridge()
                                            feedback = if (viaRelay) "Connecting to ${cfg.name} (Remote)..." else "Connecting to ${cfg.name}..."
                                            activeTab = 0
                                        },
                                        onError = { err ->
                                            pairingByCode = false
                                            feedback = err
                                        }
                                    )
                                },
                                enabled = !pairingByCode && pairCodeInput.length == 6,
                                shape = RoundedCornerShape(14.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = FoxOrange,
                                    contentColor = Color.White
                                ),
                                modifier = Modifier.height(52.dp)
                            ) {
                                Text(
                                    text = if (pairingByCode) "..." else "Connect",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 14.sp
                                )
                            }
                        }
                    }

                    if (feedback.isNotBlank()) {
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = feedback,
                            color = SubtleText,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            textAlign = TextAlign.Center
                        )
                    }

                    Spacer(modifier = Modifier.height(12.dp))

                    if (!connected && discoveredMacs.isNotEmpty()) {
                        PastelCard {
                            Text(
                                text = "NEARBY ON WI-FI",
                                color = FoxInk,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.ExtraBold,
                                letterSpacing = 0.8.sp
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            discoveredMacs.forEach { mac ->
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(vertical = 4.dp)
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = mac.name,
                                            color = FoxInk,
                                            fontSize = 15.sp,
                                            fontWeight = FontWeight.Bold
                                        )
                                        Text(
                                            text = "${mac.host}:${mac.port} • Same Wi-Fi",
                                            color = SubtleText,
                                            fontSize = 12.sp
                                        )
                                    }
                                    Button(
                                        onClick = {
                                            feedback = "Tap Allow on ${mac.name} to link!"
                                            ConnectSocketClient.requestPair(
                                                mac = mac,
                                                onApproved = { cfg ->
                                                    host = cfg.host
                                                    port = cfg.port.toString()
                                                    token = cfg.token
                                                    desktopName = cfg.name
                                                    store.save(cfg)
                                                    onStartBridge()
                                                    feedback = "Linked to ${cfg.name}!"
                                                },
                                                onRejected = { reason ->
                                                    feedback = reason
                                                }
                                            )
                                        },
                                        shape = RoundedCornerShape(14.dp),
                                        colors = ButtonDefaults.buttonColors(
                                            containerColor = FoxOrange,
                                            contentColor = Color.White
                                        )
                                    ) {
                                        Text("Connect", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                    }
                                }
                            }
                        }
                        Spacer(modifier = Modifier.height(12.dp))
                    } else if (!connected) {
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(bottom = 10.dp)
                                .clickable { runLanScan() }
                        ) {
                            Text(
                                text = if (scanningLan) "Scanning same Wi-Fi for DroidLink..." else "Tap to scan same Wi-Fi for your Mac",
                                color = SubtleText,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }

                    // Cream Card 1 — SETUP checklist (matching TASKS card)
                    PastelCard {
                        Text(
                            text = "SETUP",
                            color = FoxInk,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.ExtraBold,
                            letterSpacing = 0.8.sp
                        )
                        Spacer(modifier = Modifier.height(12.dp))
                        ChecklistRow(
                            label = "SMS, Call & Camera",
                            checked = corePermsOk,
                            onClick = { permLauncher.launch(permissionsToRequest) }
                        )
                        Spacer(modifier = Modifier.height(12.dp))
                        ChecklistRow(
                            label = "Notification Access",
                            checked = notifAccessOk,
                            onClick = onOpenNotifAccess
                        )
                        Spacer(modifier = Modifier.height(12.dp))
                        ChecklistRow(
                            label = "Background Activity",
                            checked = batteryOk,
                            onClick = onIgnoreBattery
                        )
                        Spacer(modifier = Modifier.height(12.dp))
                        ChecklistRow(
                            label = if (touchControlOk) "Remote Touch (Tap to pause)" else "Remote Touch (Paused)",
                            checked = touchControlOk,
                            onClick = {
                                if (touchControlOk && RemoteControlAccessibilityService.pauseForBanking()) {
                                    touchControlOk = false
                                    feedback = "Touch Control turned OFF — safe for banking & UPI apps!"
                                } else {
                                    context.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
                                }
                            }
                        )
                        Spacer(modifier = Modifier.height(12.dp))
                        ChecklistRow(
                            label = "All Files Access",
                            checked = allFilesOk,
                            onClick = {
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                                    try {
                                        val intent = Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION).apply {
                                            data = Uri.parse("package:${context.packageName}")
                                        }
                                        context.startActivity(intent)
                                    } catch (_: Exception) {
                                        context.startActivity(Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION))
                                    }
                                } else {
                                    permLauncher.launch(permissionsToRequest)
                                }
                            }
                        )
                        Spacer(modifier = Modifier.height(12.dp))
                        ChecklistRow(
                            label = if (bgLocationOk) "Location Map (All the time)" else "Location Map (Tap to allow)",
                            checked = locationOk,
                            onClick = {
                                if (!locationOk) {
                                    permLauncher.launch(
                                        arrayOf(
                                            Manifest.permission.ACCESS_FINE_LOCATION,
                                            Manifest.permission.ACCESS_COARSE_LOCATION
                                        )
                                    )
                                } else if (!bgLocationOk && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                                    bgLocationLauncher.launch(Manifest.permission.ACCESS_BACKGROUND_LOCATION)
                                } else {
                                    val lm = context.getSystemService(Context.LOCATION_SERVICE) as android.location.LocationManager
                                    val sysOn = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) lm.isLocationEnabled else true
                                    if (!sysOn) {
                                        feedback = "Turn ON the phone's Location switch!"
                                        context.startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
                                    } else {
                                        LocationHelper.fetchPhoneLocation(context) { loc ->
                                            ConnectSocketClient.send("phone_location", loc)
                                        }
                                        feedback = "Sent fresh phone location to Mac!"
                                    }
                                }
                            }
                        )
                    }

                    Spacer(modifier = Modifier.height(14.dp))

                    // Cream Card 2 — Status / Reminder card (matching Reminder card)
                    PastelCard {
                        Text(
                            text = if (connected) "Live Bridge" else "Reminder",
                            color = FoxInk,
                            fontSize = 17.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Spacer(modifier = Modifier.height(10.dp))
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .size(44.dp)
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(
                                        if (connected) Color(0xFFD5F0DF) else Color(0xFFD7ECFA)
                                    )
                            ) {
                                Text(
                                    text = if (connected) "✓" else "⇄",
                                    fontSize = 20.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = if (connected) Color(0xFF2B7A4B) else Color(0xFF2F6FA3)
                                )
                            }
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = if (connected) {
                                        "Syncing SMS, calls & notifications with $desktopName."
                                    } else {
                                        feedback.ifBlank { "Everything is ready — open your computer app to sync." }
                                    },
                                    color = FoxInk,
                                    fontSize = 14.sp,
                                    lineHeight = 19.sp
                                )
                                if (host.isNotBlank()) {
                                    Text(
                                        text = "$host:$port",
                                        color = SubtleText,
                                        fontSize = 12.sp
                                    )
                                }
                            }
                        }
                        if (connected) {
                            Spacer(modifier = Modifier.height(12.dp))
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Box(
                                    contentAlignment = Alignment.Center,
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(40.dp)
                                        .clip(RoundedCornerShape(14.dp))
                                        .background(if (mirrorActive) Color(0xFFFDE4E1) else Color(0xFFFFEFE3))
                                        .border(
                                            1.dp,
                                            if (mirrorActive) Color(0xFFE7958A) else FoxOrange.copy(alpha = 0.45f),
                                            RoundedCornerShape(14.dp)
                                        )
                                        .clickable {
                                            if (mirrorActive) {
                                                ScreenMirrorService.stop(context)
                                            } else {
                                                context.startActivity(ScreenCaptureRequestActivity.createIntent(context))
                                            }
                                        }
                                ) {
                                    Text(
                                        text = if (mirrorActive) "Stop Share" else "Share Screen",
                                        color = if (mirrorActive) Color(0xFFA83324) else FoxOrange,
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                                Box(
                                    contentAlignment = Alignment.Center,
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(40.dp)
                                        .clip(RoundedCornerShape(14.dp))
                                        .background(Color(0xFFEAF6EE))
                                        .border(1.dp, Color(0xFF9AD0AE), RoundedCornerShape(14.dp))
                                        .clickable { sendFilesLauncher.launch(arrayOf("*/*")) }
                                ) {
                                    Text(
                                        text = "Send Files",
                                        color = Color(0xFF287347),
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                            }
                            if (macCoords != null) {
                                Spacer(modifier = Modifier.height(8.dp))
                                Box(
                                    contentAlignment = Alignment.Center,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(38.dp)
                                        .clip(RoundedCornerShape(13.dp))
                                        .background(Color(0xFFEDE5FC))
                                        .border(1.dp, Color(0xFFCBB6F8), RoundedCornerShape(13.dp))
                                        .clickable {
                                            val c = macCoords ?: return@clickable
                                            val geo = Uri.parse("geo:${c.lat},${c.lng}?q=${c.lat},${c.lng}(${Uri.encode(desktopName)})")
                                            try {
                                                context.startActivity(Intent(Intent.ACTION_VIEW, geo))
                                            } catch (_: Exception) {
                                                context.startActivity(
                                                    Intent(Intent.ACTION_VIEW, Uri.parse("https://www.openstreetmap.org/?mlat=${c.lat}&mlon=${c.lng}#map=16/${c.lat}/${c.lng}"))
                                                )
                                            }
                                        }
                                ) {
                                    Text(
                                        text = "View $desktopName on Map",
                                        color = NavActiveBg,
                                        fontSize = 12.5.sp,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                            }
                        }
                    }
                } else if (activeTab == 1) {
                    Spacer(modifier = Modifier.height(10.dp))
                    Text(
                        text = "$desktopName Files",
                        color = FoxInk,
                        fontSize = 23.sp,
                        fontWeight = FontWeight.ExtraBold
                    )
                    Text(
                        text = if (connected) {
                            macBatteryText.ifBlank { "Browse files from your computer" }
                        } else {
                            "Connect to your computer first"
                        },
                        color = SubtleText,
                        fontSize = 12.5.sp,
                        modifier = Modifier.padding(top = 2.dp, bottom = 10.dp)
                    )

                    // Quick shortcut chips: Home / Desktop / Documents / Downloads / Pictures / Movies / Music
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState())
                            .padding(bottom = 10.dp)
                    ) {
                        macShortcuts.forEach { folder ->
                            val targetPath = if (folder == "Home") "" else folder
                            val isSel = if (folder == "Home") macPath.isBlank() else (macPath == folder || macPath.startsWith("$folder/"))
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .height(34.dp)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(if (isSel) FoxOrange else PastelCream)
                                    .clickable(enabled = connected) {
                                        macFilesLoading = true
                                        macFilesError = ""
                                        ConnectSocketClient.send("mac_files_list_req", mapOf("path" to targetPath))
                                    }
                                    .padding(horizontal = 14.dp)
                            ) {
                                Text(
                                    text = folder,
                                    color = if (isSel) Color.White else FoxInk,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }

                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.fillMaxWidth().padding(bottom = 10.dp)
                    ) {
                        OutlinedButton(
                            onClick = {
                                macFilesLoading = true
                                ConnectSocketClient.send("mac_files_list_req", mapOf("path" to macParentPath))
                            },
                            enabled = connected && macPath.isNotBlank(),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.weight(1f).height(38.dp)
                        ) {
                            Text("↑ Up", color = FoxInk, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        }
                        OutlinedButton(
                            onClick = {
                                ConnectSocketClient.send("mac_clipboard_req", emptyMap<String, Any>())
                            },
                            enabled = connected,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.weight(1f).height(38.dp)
                        ) {
                            Text("Pull Clip", color = FoxInk, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        }
                        OutlinedButton(
                            onClick = {
                                macFilesLoading = true
                                ConnectSocketClient.send("mac_files_list_req", mapOf("path" to macPath))
                            },
                            enabled = connected,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.weight(1f).height(38.dp)
                        ) {
                            Text("Refresh", color = FoxInk, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        }
                    }

                    if (macDownloadText.isNotBlank()) {
                        PastelCard {
                            Text(macDownloadText, color = FoxInk, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                        }
                        Spacer(modifier = Modifier.height(10.dp))
                    }

                    PastelCard {
                        Text(
                            text = if (macPath.isBlank()) "/Home" else "/$macPath",
                            color = SubtleText,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(bottom = 8.dp)
                        )
                        if (macFileList.isNotEmpty()) {
                            OutlinedTextField(
                                value = macSearchQuery,
                                onValueChange = { macSearchQuery = it },
                                placeholder = { Text("Search files in this folder...", fontSize = 12.5.sp) },
                                singleLine = true,
                                shape = RoundedCornerShape(12.dp),
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedBorderColor = FoxOrange,
                                    unfocusedBorderColor = HollowLavender,
                                    focusedTextColor = FoxInk,
                                    unfocusedTextColor = FoxInk
                                ),
                                modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp)
                            )
                        }
                        val filteredMacFiles = remember(macFileList, macSearchQuery) {
                            val q = macSearchQuery.trim().lowercase()
                            if (q.isEmpty()) macFileList else macFileList.filter { it.name.lowercase().contains(q) }
                        }
                        if (macFilesError.isNotBlank()) {
                            Text(macFilesError, color = Color(0xFFB91C1C), fontSize = 12.5.sp)
                        } else if (!connected) {
                            Text("Pair & connect to browse your Mac's Desktop, Documents, and Downloads.", color = SubtleText, fontSize = 13.sp)
                        } else if (macFilesLoading) {
                            Text("Loading folders from $desktopName...", color = SubtleText, fontSize = 13.sp)
                        } else if (filteredMacFiles.isEmpty()) {
                            Text(if (macSearchQuery.isBlank()) "Folder is empty." else "No matching files.", color = SubtleText, fontSize = 13.sp)
                        } else {
                            filteredMacFiles.forEach { item ->
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(12.dp))
                                        .clickable {
                                            if (item.isDir) {
                                                macFilesLoading = true
                                                macFilesError = ""
                                                macSearchQuery = ""
                                                ConnectSocketClient.send("mac_files_list_req", mapOf("path" to item.path))
                                            } else if (isMacImageFile(item.name)) {
                                                macPreviewItem = item
                                                macPreviewBitmap = null
                                                macPreviewVideoUrl = null
                                                macPreviewError = ""
                                                macPreviewLoading = true
                                                ConnectSocketClient.send("mac_image_preview_req", mapOf("path" to item.path))
                                            } else if (isMacVideoFile(item.name)) {
                                                macPreviewItem = item
                                                macPreviewBitmap = null
                                                macPreviewVideoUrl = null
                                                macPreviewError = ""
                                                macPreviewLoading = true
                                                ConnectSocketClient.send("mac_video_preview_req", mapOf("path" to item.path))
                                            } else {
                                                macDownloadText = "Tap \"Save\" to download ${item.name}"
                                            }
                                        }
                                        .padding(vertical = 8.dp, horizontal = 4.dp)
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                        modifier = Modifier.weight(1f)
                                    ) {
                                        Text(macFileEmoji(item.name, item.isDir), fontSize = 18.sp)
                                        Column {
                                            Text(item.name, color = FoxInk, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                                            Text(
                                                text = if (item.isDir) "Folder" else if (isMacImageFile(item.name)) "${formatMacBytes(item.size)} · Tap to preview" else if (isMacVideoFile(item.name)) "${formatMacBytes(item.size)} · Tap to play" else formatMacBytes(item.size),
                                                color = SubtleText,
                                                fontSize = 11.sp
                                            )
                                        }
                                    }
                                    Box(
                                        contentAlignment = Alignment.Center,
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(if (item.isDir) Color(0xFFF3ECFA) else Color(0xFFFFEDE0))
                                            .clickable {
                                                if (item.isDir) {
                                                    macFilesLoading = true
                                                    macFilesError = ""
                                                    macSearchQuery = ""
                                                    ConnectSocketClient.send("mac_files_list_req", mapOf("path" to item.path))
                                                } else {
                                                    macDownloadText = "Requesting ${item.name}..."
                                                    ConnectSocketClient.send("mac_file_get_req", mapOf("path" to item.path))
                                                }
                                            }
                                            .padding(horizontal = 12.dp, vertical = 6.dp)
                                    ) {
                                        Text(
                                            text = if (item.isDir) "Open" else "Save",
                                            color = if (item.isDir) NavActiveBg else FoxOrange,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.Bold
                                        )
                                    }
                                }
                            }
                        }
                    }
                } else if (activeTab == 2) {
                    Spacer(modifier = Modifier.height(18.dp))
                    Text(
                        text = "Phone Permissions",
                        color = FoxInk,
                        fontSize = 24.sp,
                        fontWeight = FontWeight.ExtraBold
                    )
                    Text(
                        text = "Tap each row below until all circles turn green.",
                        color = SubtleText,
                        fontSize = 13.sp,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.padding(top = 4.dp, bottom = 18.dp)
                    )

                    PastelCard {
                        ChecklistRow(
                            label = "1. Grant SMS, Call & Camera",
                            checked = corePermsOk,
                            onClick = { permLauncher.launch(permissionsToRequest) }
                        )
                        Spacer(modifier = Modifier.height(16.dp))
                        ChecklistRow(
                            label = "2. Enable Notification Access",
                            checked = notifAccessOk,
                            onClick = onOpenNotifAccess
                        )
                        Spacer(modifier = Modifier.height(16.dp))
                        ChecklistRow(
                            label = "3. Allow Background Activity",
                            checked = batteryOk,
                            onClick = onIgnoreBattery
                        )
                        Spacer(modifier = Modifier.height(16.dp))
                        ChecklistRow(
                            label = "4. Allow All Files Access (Downloads & Docs)",
                            checked = allFilesOk,
                            onClick = {
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                                    try {
                                        val intent = Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION).apply {
                                            data = Uri.parse("package:${context.packageName}")
                                        }
                                        context.startActivity(intent)
                                    } catch (_: Exception) {
                                        context.startActivity(Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION))
                                    }
                                } else {
                                    permLauncher.launch(permissionsToRequest)
                                }
                            }
                        )
                    }

                    if (!corePermsOk || !notifAccessOk) {
                        Spacer(modifier = Modifier.height(14.dp))
                        PastelCard {
                            Text(
                                text = "New Phone? Unlock SMS & Call Logs",
                                color = FoxInk,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Bold
                            )
                            Spacer(modifier = Modifier.height(6.dp))
                            Text(
                                text = "If SMS, Call Logs, or Notification Access appear blocked:\n" +
                                    "1. Tap Open App Info below\n" +
                                    "2. Tap ⋮ (top-right) → Allow restricted settings\n" +
                                    "3. Come back and tap each checklist row above",
                                color = SubtleText,
                                fontSize = 12.5.sp,
                                lineHeight = 19.sp
                            )
                            Spacer(modifier = Modifier.height(10.dp))
                            Button(
                                onClick = {
                                    val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                                        data = Uri.parse("package:${context.packageName}")
                                    }
                                    context.startActivity(intent)
                                },
                                shape = RoundedCornerShape(12.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = FoxOrange, contentColor = Color.White),
                                modifier = Modifier.fillMaxWidth().height(40.dp)
                            ) {
                                Text("Open App Info", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(14.dp))

                    PastelCard {
                        Text(
                            text = "Background Tip",
                            color = FoxInk,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Bold
                        )
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = "Lock DroidLink in Recents so SMS and call sync stay active in the background.",
                            color = SubtleText,
                            fontSize = 13.sp,
                            lineHeight = 19.sp
                        )
                    }
                } else {
                    Spacer(modifier = Modifier.height(18.dp))
                    Text(
                        text = "Manual Connect",
                        color = FoxInk,
                        fontSize = 24.sp,
                        fontWeight = FontWeight.ExtraBold
                    )
                    Text(
                        text = status,
                        color = SubtleText,
                        fontSize = 13.sp,
                        modifier = Modifier.padding(top = 4.dp, bottom = 14.dp)
                    )

                    OutlinedButton(
                        onClick = { uploadQrLauncher.launch("image/*") },
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.fillMaxWidth().height(46.dp)
                    ) {
                        Text("Upload Pairing QR Image", color = FoxInk, fontWeight = FontWeight.Bold)
                    }

                    Spacer(modifier = Modifier.height(14.dp))

                    PastelCard {
                        val fieldColors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = FoxOrange,
                            unfocusedBorderColor = HollowLavender,
                            focusedLabelColor = FoxOrange,
                            focusedTextColor = FoxInk,
                            unfocusedTextColor = FoxInk
                        )
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            OutlinedTextField(
                                value = phoneName,
                                onValueChange = { phoneName = it },
                                label = { Text("This Phone Name (e.g. Mom's Phone)") },
                                modifier = Modifier.weight(1f),
                                singleLine = true,
                                shape = RoundedCornerShape(14.dp),
                                colors = fieldColors
                            )
                            Button(
                                onClick = {
                                    store.saveDeviceName(phoneName)
                                    ConnectSocketClient.customDeviceName = phoneName.trim()
                                    if (ConnectSocketClient.isConnected) {
                                        ConnectSocketClient.send("device_status", com.ganesh.connect.service.PhoneDataHelper.getBatteryStatus(context))
                                    }
                                    feedback = if (phoneName.isBlank()) "Reset to default model name" else "Saved as ${phoneName.trim()}!"
                                },
                                shape = RoundedCornerShape(12.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = FoxOrange, contentColor = Color.White)
                            ) {
                                Text("Save", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                            }
                        }
                        Spacer(modifier = Modifier.height(10.dp))
                        OutlinedTextField(
                            value = host,
                            onValueChange = { host = it },
                            label = { Text("Computer Address") },
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = true,
                            shape = RoundedCornerShape(14.dp),
                            colors = fieldColors
                        )
                        Spacer(modifier = Modifier.height(10.dp))
                        OutlinedTextField(
                            value = port,
                            onValueChange = { port = it },
                            label = { Text("Port") },
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = true,
                            shape = RoundedCornerShape(14.dp),
                            colors = fieldColors
                        )
                        Spacer(modifier = Modifier.height(10.dp))
                        OutlinedTextField(
                            value = token,
                            onValueChange = { token = it },
                            label = { Text("Pairing Token") },
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = true,
                            shape = RoundedCornerShape(14.dp),
                            colors = fieldColors
                        )
                        Spacer(modifier = Modifier.height(14.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Button(
                                onClick = {
                                    val cfg = PairingConfig(
                                        host = host.trim(),
                                        port = port.toIntOrNull() ?: 8765,
                                        token = token.trim(),
                                        name = desktopName
                                    )
                                    store.save(cfg)
                                    onStartBridge()
                                    feedback = "Connecting to ${cfg.host}..."
                                    activeTab = 0
                                },
                                shape = RoundedCornerShape(14.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = FoxOrange,
                                    contentColor = Color.White
                                ),
                                modifier = Modifier.weight(1f).height(46.dp)
                            ) {
                                Text("Connect", fontWeight = FontWeight.Bold)
                            }
                            OutlinedButton(
                                onClick = {
                                    onStopBridge()
                                    feedback = "Disconnected"
                                },
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier.weight(1f).height(46.dp)
                            ) {
                                Text("Disconnect", color = FoxInk)
                            }
                        }
                    }
                }

                Spacer(modifier = Modifier.height(18.dp))
            }

            // Rounded Cream Bottom Navigation Bar (matching reference!)
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(
                        PastelCream,
                        RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)
                    )
                    .navigationBarsPadding()
                    .padding(horizontal = 20.dp, vertical = 14.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    BottomTabItem(
                        label = "Home",
                        glyph = "⌂",
                        active = activeTab == 0,
                        onClick = { activeTab = 0 }
                    )
                    BottomTabItem(
                        label = "Mac",
                        glyph = "⌘",
                        active = activeTab == 1,
                        onClick = { activeTab = 1 }
                    )
                    BottomTabItem(
                        label = "Setup",
                        glyph = "✓",
                        active = activeTab == 2,
                        onClick = { activeTab = 2 }
                    )
                    BottomTabItem(
                        label = "Link",
                        glyph = "⇄",
                        active = activeTab == 3,
                        onClick = { activeTab = 3 }
                    )
                }
            }
        }
    }
}

@Composable
private fun PastelCard(content: @Composable () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .shadow(
                elevation = 10.dp,
                shape = RoundedCornerShape(24.dp),
                ambientColor = Color(0x1F6C4AA8),
                spotColor = Color(0x1A6C4AA8)
            )
            .background(PastelCream, RoundedCornerShape(24.dp))
            .padding(20.dp)
    ) {
        content()
    }
}

@Composable
private fun ChecklistRow(
    label: String,
    checked: Boolean,
    onClick: () -> Unit
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 4.dp)
    ) {
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier
                .size(28.dp)
                .clip(CircleShape)
                .then(
                    if (checked) {
                        Modifier.background(SoftGreenCheck)
                    } else {
                        Modifier
                            .background(Color.Transparent)
                            .border(2.dp, HollowLavender, CircleShape)
                    }
                )
        ) {
            if (checked) {
                Text(
                    text = "✓",
                    color = Color.White,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.ExtraBold
                )
            }
        }
        Spacer(modifier = Modifier.width(14.dp))
        Text(
            text = label,
            color = FoxInk,
            fontSize = 16.sp,
            fontWeight = FontWeight.Medium
        )
    }
}

@Composable
private fun BottomTabItem(
    label: String,
    glyph: String,
    active: Boolean,
    onClick: () -> Unit
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier
            .clip(RoundedCornerShape(14.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 2.dp)
    ) {
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier
                .size(34.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(if (active) NavActiveBg else Color.Transparent)
        ) {
            Text(
                text = glyph,
                color = if (active) Color.White else NavInactive,
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold
            )
        }
        Text(
            text = label,
            color = if (active) FoxInk else SubtleText,
            fontSize = 11.sp,
            fontWeight = if (active) FontWeight.Bold else FontWeight.Medium
        )
    }
}

private data class MacEntry(
    val name: String,
    val path: String,
    val isDir: Boolean,
    val size: Long
)

private fun formatMacBytes(bytes: Long): String = when {
    bytes >= 1024L * 1024L * 1024L -> String.format("%.2f GB", bytes / (1024.0 * 1024.0 * 1024.0))
    bytes >= 1024L * 1024L -> String.format("%.1f MB", bytes / (1024.0 * 1024.0))
    bytes >= 1024L -> "${bytes / 1024L} KB"
    else -> "$bytes B"
}

private fun isMacImageFile(name: String): Boolean {
    val ext = name.substringAfterLast('.', "").lowercase()
    return ext in setOf("jpg", "jpeg", "png", "webp", "gif", "heic", "bmp", "tif", "tiff")
}

private fun isMacVideoFile(name: String): Boolean {
    val ext = name.substringAfterLast('.', "").lowercase()
    return ext in setOf("mp4", "mov", "m4v", "webm", "mkv", "3gp")
}

private fun macFileEmoji(name: String, isDir: Boolean): String {
    if (isDir) return "📁"
    val ext = name.substringAfterLast('.', "").lowercase()
    return when (ext) {
        "jpg", "jpeg", "png", "webp", "gif", "heic", "svg" -> "🖼️"
        "mp4", "mov", "mkv", "avi", "webm", "m4v" -> "🎬"
        "mp3", "m4a", "wav", "flac", "ogg" -> "🎵"
        "pdf" -> "📕"
        "zip", "tar", "gz", "rar", "7z" -> "🗜️"
        "apk", "dmg", "exe", "pkg" -> "📦"
        "kt", "java", "js", "jsx", "ts", "tsx", "py", "json", "html", "css", "md" -> "💻"
        else -> "📄"
    }
}
