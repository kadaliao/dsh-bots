package com.kadaliao.dshbots

import android.app.Activity
import android.content.Intent
import android.os.Bundle

/**
 * What a tap on Xiaomi's notice opens (GetuiPush.kt). The notice cannot say what it is about, only which registration
 * it came for (`s`), so the app opens that computer's Waiting tab; or as usual, when it knows no such registration.
 */
class PushNoticeActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val computer = intent?.getStringExtra("s")?.let { PushStore(this).keys(it) }?.computerId
        // As a tap on one of the app's own notifications does (PushService.kt).
        startActivity(Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            if (computer != null) putExtra(MainActivity.ROUTE_EXTRA, hashMapOf("computer" to computer, "kind" to "ask"))
        })
        finish()
    }
}
