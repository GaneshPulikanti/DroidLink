package com.ganesh.connect

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.media.projection.MediaProjectionManager
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import com.ganesh.connect.net.ConnectSocketClient
import com.ganesh.connect.service.RemoteControlAccessibilityService
import com.ganesh.connect.service.ScreenMirrorService

/**
 * Lightweight invisible trampoline Activity that requests Android's standard
 * MediaProjection screen-casting permission — no Developer Options required.
 */
class ScreenCaptureRequestActivity : ComponentActivity() {
    private val captureLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val data = result.data
        if (result.resultCode == Activity.RESULT_OK && data != null) {
            ScreenMirrorService.start(this, result.resultCode, data)
        } else {
            ConnectSocketClient.send(
                "screen_status",
                mapOf(
                    "active" to false,
                    "touchEnabled" to RemoteControlAccessibilityService.isEnabled(this),
                    "reason" to "canceled"
                )
            )
        }
        finish()
        overridePendingTransition(0, 0)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) {
            val mpm = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            captureLauncher.launch(mpm.createScreenCaptureIntent())
        }
    }

    companion object {
        fun createIntent(context: Context): Intent {
            return Intent(context, ScreenCaptureRequestActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            }
        }
    }
}
