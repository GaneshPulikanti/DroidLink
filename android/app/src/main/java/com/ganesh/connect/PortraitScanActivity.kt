package com.ganesh.connect

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.EaseInOutSine
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathOperation
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowInsetsControllerCompat
import com.ganesh.connect.data.QrImageDecoder
import com.ganesh.connect.ui.FoxInk
import com.ganesh.connect.ui.FoxOrange
import com.ganesh.connect.ui.PastelCream
import com.google.zxing.client.android.Intents
import com.journeyapps.barcodescanner.BarcodeCallback
import com.journeyapps.barcodescanner.CaptureManager
import com.journeyapps.barcodescanner.DecoratedBarcodeView
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private val ScanLavenderTop = Color(0xFFCBB6F8)
private val ScanLavenderMid = Color(0xFFE7D6F9)
private val ScanPeachLow = Color(0xFFFCE0C8)
private val ScanPeachBottom = Color(0xFFF8D1B5)

/**
 * Custom portrait QR scanner styled with the exact same lavender-to-peach
 * pastel palette as the Connect Fox home screen.
 * The camera preview shows strictly inside the rounded scan window.
 */
class PortraitScanActivity : ComponentActivity() {
    private var capture: CaptureManager? = null
    private var barcodeView: DecoratedBarcodeView? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        WindowInsetsControllerCompat(window, window.decorView).isAppearanceLightStatusBars = true
        WindowInsetsControllerCompat(window, window.decorView).isAppearanceLightNavigationBars = true

        val hasFlash = packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_FLASH)

        setContent {
            var torchOn by remember { mutableStateOf(false) }
            val scope = rememberCoroutineScope()

            val pickQrLauncher = rememberLauncherForActivityResult(
                ActivityResultContracts.GetContent()
            ) { uri ->
                if (uri == null) return@rememberLauncherForActivityResult
                scope.launch {
                    val decoded = withContext(Dispatchers.IO) {
                        QrImageDecoder.decodeFromUri(this@PortraitScanActivity, uri)
                    }
                    if (!decoded.isNullOrBlank()) {
                        val resultIntent = Intent().putExtra(Intents.Scan.RESULT, decoded)
                        setResult(Activity.RESULT_OK, resultIntent)
                        finish()
                    } else {
                        Toast.makeText(
                            this@PortraitScanActivity,
                            "No QR code found in that image.",
                            Toast.LENGTH_SHORT
                        ).show()
                    }
                }
            }

            val scanTransition = rememberInfiniteTransition(label = "scan")
            val scanProgress by scanTransition.animateFloat(
                initialValue = 0.08f,
                targetValue = 0.92f,
                animationSpec = infiniteRepeatable(
                    animation = tween(1900, easing = EaseInOutSine),
                    repeatMode = RepeatMode.Reverse
                ),
                label = "scanLine"
            )

            DisposableEffect(Unit) {
                onDispose {
                    capture?.onDestroy()
                }
            }

            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(ScanLavenderTop, ScanLavenderMid, ScanPeachLow, ScanPeachBottom)
                        )
                    )
                    .statusBarsPadding()
                    .navigationBarsPadding()
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(horizontal = 24.dp, vertical = 16.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.SpaceBetween
                ) {
                    // Top header with close button
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .size(42.dp)
                                .shadow(6.dp, CircleShape, spotColor = Color(0x286C4AA8))
                                .clip(CircleShape)
                                .background(PastelCream)
                                .clickable { finish() }
                        ) {
                            Text(
                                text = "✕",
                                color = FoxInk,
                                fontSize = 18.sp,
                                fontWeight = FontWeight.Bold
                            )
                        }

                        Text(
                            text = "Scan QR Code",
                            color = FoxInk,
                            fontSize = 19.sp,
                            fontWeight = FontWeight.ExtraBold
                        )

                        Spacer(modifier = Modifier.size(42.dp))
                    }

                    // Centered Portrait Scan Frame with pastel surrounding background
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth(0.86f)
                                .aspectRatio(1f)
                                .shadow(
                                    elevation = 16.dp,
                                    shape = RoundedCornerShape(30.dp),
                                    spotColor = Color(0x336C4AA8)
                                )
                                .clip(RoundedCornerShape(30.dp))
                                .background(PastelCream)
                                .padding(6.dp)
                                .clip(RoundedCornerShape(24.dp))
                        ) {
                            // Live camera strictly clipped inside the rounded scan window
                            AndroidView(
                                modifier = Modifier.fillMaxSize(),
                                factory = { ctx ->
                                    DecoratedBarcodeView(ctx).apply {
                                        // Hide ZXing's default dark viewfinder & status text
                                        viewFinder.visibility = android.view.View.GONE
                                        statusView.visibility = android.view.View.GONE
                                        this@PortraitScanActivity.barcodeView = this

                                        decodeContinuous(BarcodeCallback { result ->
                                            val text = result?.text
                                            if (!text.isNullOrBlank()) {
                                                pause()
                                                val data = android.content.Intent().apply {
                                                    putExtra("SCAN_RESULT", text)
                                                    putExtra("SCAN_RESULT_FORMAT", result.barcodeFormat?.toString())
                                                }
                                                setResult(RESULT_OK, data)
                                                finish()
                                            }
                                        })

                                        val mgr = CaptureManager(this@PortraitScanActivity, this)
                                        mgr.initializeFromIntent(intent, savedInstanceState)
                                        mgr.onResume()
                                        capture = mgr
                                    }
                                }
                            )

                            // Crisp rounded corner brackets + animated orange scan line
                            Canvas(modifier = Modifier.fillMaxSize()) {
                                val w = size.width
                                val h = size.height
                                val pad = 16.dp.toPx()
                                val cornerLen = 34.dp.toPx()
                                val r = 18.dp.toPx()
                                val strokeW = 5.dp.toPx()

                                // Subtle outer border mask matching pastel vibe
                                val framePath = Path().apply {
                                    addRoundRect(
                                        RoundRect(
                                            rect = Rect(0f, 0f, w, h),
                                            cornerRadius = CornerRadius(24.dp.toPx())
                                        )
                                    )
                                }
                                val innerHole = Path().apply {
                                    addRoundRect(
                                        RoundRect(
                                            rect = Rect(pad, pad, w - pad, h - pad),
                                            cornerRadius = CornerRadius(r)
                                        )
                                    )
                                }
                                val borderMask = Path().apply {
                                    op(framePath, innerHole, PathOperation.Difference)
                                }
                                drawPath(
                                    borderMask,
                                    color = ScanLavenderMid.copy(alpha = 0.35f)
                                )

                                // Animated scan beam
                                val lineY = pad + (h - pad * 2) * scanProgress
                                drawLine(
                                    brush = Brush.horizontalGradient(
                                        colors = listOf(
                                            Color.Transparent,
                                            FoxOrange,
                                            Color(0xFFFFB27A),
                                            FoxOrange,
                                            Color.Transparent
                                        )
                                    ),
                                    start = Offset(pad + 8.dp.toPx(), lineY),
                                    end = Offset(w - pad - 8.dp.toPx(), lineY),
                                    strokeWidth = 3.5.dp.toPx(),
                                    cap = StrokeCap.Round
                                )

                                // 4 cute warm-orange rounded corner brackets
                                val stroke = Stroke(width = strokeW, cap = StrokeCap.Round)
                                val left = pad
                                val top = pad
                                val right = w - pad
                                val bottom = h - pad

                                // Top-left
                                drawPath(Path().apply {
                                    moveTo(left, top + cornerLen)
                                    lineTo(left, top + r)
                                    quadraticTo(left, top, left + r, top)
                                    lineTo(left + cornerLen, top)
                                }, FoxOrange, style = stroke)

                                // Top-right
                                drawPath(Path().apply {
                                    moveTo(right - cornerLen, top)
                                    lineTo(right - r, top)
                                    quadraticTo(right, top, right, top + r)
                                    lineTo(right, top + cornerLen)
                                }, FoxOrange, style = stroke)

                                // Bottom-left
                                drawPath(Path().apply {
                                    moveTo(left, bottom - cornerLen)
                                    lineTo(left, bottom - r)
                                    quadraticTo(left, bottom, left + r, bottom)
                                    lineTo(left + cornerLen, bottom)
                                }, FoxOrange, style = stroke)

                                // Bottom-right
                                drawPath(Path().apply {
                                    moveTo(right - cornerLen, bottom)
                                    lineTo(right - r, bottom)
                                    quadraticTo(right, bottom, right, bottom - r)
                                    lineTo(right, bottom - cornerLen)
                                }, FoxOrange, style = stroke)
                            }
                        }

                        Spacer(modifier = Modifier.height(22.dp))

                        // Cream hint card matching home screen style
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .shadow(
                                    elevation = 10.dp,
                                    shape = RoundedCornerShape(22.dp),
                                    spotColor = Color(0x1F6C4AA8)
                                )
                                .background(PastelCream, RoundedCornerShape(22.dp))
                                .padding(horizontal = 20.dp, vertical = 16.dp)
                        ) {
                            Text(
                                text = "Point your camera at the QR code inside DroidLink → Pair Phone on your Mac.",
                                color = FoxInk,
                                fontSize = 14.sp,
                                lineHeight = 20.sp,
                                fontWeight = FontWeight.Medium,
                                textAlign = TextAlign.Center
                            )
                        }
                    }

                    // Bottom actions: Upload QR image + Flashlight toggle
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .shadow(8.dp, RoundedCornerShape(20.dp), spotColor = Color(0x286C4AA8))
                                .clip(RoundedCornerShape(20.dp))
                                .background(PastelCream)
                                .clickable { pickQrLauncher.launch("image/*") }
                                .padding(horizontal = 20.dp, vertical = 12.dp)
                        ) {
                            Text(
                                text = "Upload QR",
                                color = FoxInk,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Bold
                            )
                        }
                        if (hasFlash) {
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .shadow(8.dp, RoundedCornerShape(20.dp), spotColor = Color(0x286C4AA8))
                                    .clip(RoundedCornerShape(20.dp))
                                    .background(if (torchOn) FoxOrange else PastelCream)
                                    .clickable {
                                        torchOn = !torchOn
                                        if (torchOn) barcodeView?.setTorchOn() else barcodeView?.setTorchOff()
                                    }
                                    .padding(horizontal = 20.dp, vertical = 12.dp)
                            ) {
                                Text(
                                    text = if (torchOn) "Flash: ON" else "Flash: OFF",
                                    color = if (torchOn) Color.White else FoxInk,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        capture?.onResume()
        barcodeView?.resume()
    }

    override fun onPause() {
        barcodeView?.pause()
        capture?.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        capture?.onDestroy()
        super.onDestroy()
    }
}
