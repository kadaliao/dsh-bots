package com.kadaliao.dshbots

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.webkit.MimeTypeMap
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailabilityLight
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File

/** The app's side of notifications on Android (`dshbots/push`, the same calls as ios/Runner/PushPlugin.swift). */
class MainActivity : FlutterActivity() {
    companion object {
        const val ROUTE_EXTRA = "dshbots.route"
        private const val PERMISSION_REQUEST = 7801
    }

    private var channel: MethodChannel? = null
    private var launchRoute: Map<String, String>? = null
    private var dartListens = false
    private var permissionResult: MethodChannel.Result? = null

    @Suppress("UNCHECKED_CAST", "DEPRECATION")
    private fun routeOf(intent: Intent?): Map<String, String>? = intent?.getSerializableExtra(ROUTE_EXTRA) as? HashMap<String, String>

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        launchRoute = routeOf(intent)
        val store = PushStore(this)
        channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "dshbots/push").apply {
            setMethodCallHandler { call, result ->
                when (call.method) {
                    "permission" -> result.success(permission())
                    "requestPermission" -> {
                        if (Build.VERSION.SDK_INT >= 33 && permission() != "granted") {
                            permissionResult = result
                            ActivityCompat.requestPermissions(this@MainActivity, arrayOf(Manifest.permission.POST_NOTIFICATIONS), PERMISSION_REQUEST)
                        } else {
                            result.success(NotificationManagerCompat.from(this@MainActivity).areNotificationsEnabled())
                        }
                    }
                    "token" -> token(store, result)
                    "channels" -> result.success(mapOf("channel" to channelOf(store), "available" to channels(), "xiaomi" to GetuiPush.xiaomi(this@MainActivity)))
                    "setChannel" -> {
                        val a = call.arguments as? Map<*, *>
                        val to = a?.get("channel") as? String
                        if (to == null || to !in channels()) {
                            result.error("args", "channel", null)
                        } else {
                            store.channel = to
                            if (to == "getui") GetuiPush.start(this@MainActivity, withXiaomi = a["xiaomi"] == true) else GetuiPush.stop(this@MainActivity)
                            result.success(null)
                        }
                    }
                    "saveKeys" -> {
                        val a = call.arguments as? Map<*, *>
                        val id = a?.get("id") as? String
                        val computer = a?.get("computerId") as? String
                        val d = a?.get("d") as? String
                        val p = a?.get("p") as? String
                        val auth = a?.get("auth") as? String
                        if (id == null || computer == null || d == null || p == null || auth == null) {
                            result.error("args", "id, computerId, d, p and auth", null)
                        } else {
                            store.save(id, computer, d, p, auth)
                            result.success(null)
                        }
                    }
                    "deleteKeys" -> {
                        ((call.arguments as? Map<*, *>)?.get("id") as? String)?.let { store.delete(it) }
                        result.success(null)
                    }
                    "openSettings" -> {
                        startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
                        result.success(null)
                    }
                    "showing" -> {
                        PushService.showing = (call.arguments as? Map<*, *>)?.get("computer") as? String
                        result.success(null)
                    }
                    "setBadge" -> result.success(null)
                    "takeLaunchRoute" -> {
                        dartListens = true
                        result.success(launchRoute)
                        launchRoute = null
                    }
                    else -> result.notImplemented()
                }
            }
        }
        PushService.ensureChannels(this)
        if (channelOf(store) == "getui") GetuiPush.start(this) else GetuiPush.stop(this)
        // Files (`dshbots/files`, lib/ui/file_preview.dart): `preview { path }` opens a downloaded file in the app that
        // opens its type; false when there is none (or for APKs, which fall back to the share sheet).
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "dshbots/files").setMethodCallHandler { call, result ->
            when (call.method) {
                "preview" -> result.success(((call.arguments as? Map<*, *>)?.get("path") as? String)?.let { openFile(File(it)) } ?: false)
                else -> result.notImplemented()
            }
        }
        // Self-updates (`dshbots/update`, lib/core/update.dart): only verified APKs inside cacheDir/updates/.
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "dshbots/update").setMethodCallHandler { call, result ->
            when (call.method) {
                "canInstall" -> result.success(packageManager.canRequestPackageInstalls())
                "openInstallSettings" -> result.success(openUnknownAppSourcesSettings())
                "install" -> result.success(((call.arguments as? Map<*, *>)?.get("path") as? String)?.let { installUpdateApk(File(it)) } ?: false)
                else -> result.notImplemented()
            }
        }
    }

    private fun openFile(file: File): Boolean {
        if (!UpdateFiles.isPreviewAllowed(cacheDir, file, null)) return false
        val type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(file.extension.lowercase()) ?: return false
        if (!UpdateFiles.isPreviewAllowed(cacheDir, file, type)) return false
        val uri = try {
            FileProvider.getUriForFile(this, "$packageName.preview", file)
        } catch (e: IllegalArgumentException) {
            return false
        }
        val view = Intent(Intent.ACTION_VIEW).setDataAndType(uri, type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        return try {
            startActivity(view)
            true
        } catch (e: ActivityNotFoundException) {
            false
        }
    }

    private fun openUnknownAppSourcesSettings(): Boolean {
        val packageUri = Uri.parse("package:$packageName")
        return try {
            startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, packageUri))
            true
        } catch (e: ActivityNotFoundException) {
            try {
                startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri))
                true
            } catch (_: ActivityNotFoundException) {
                false
            }
        }
    }

    private fun installUpdateApk(file: File): Boolean {
        if (!UpdateFiles.isInstallableUpdateApk(cacheDir, file)) return false
        if (!packageManager.canRequestPackageInstalls()) return false
        val uri = try {
            FileProvider.getUriForFile(this, "$packageName.preview", file)
        } catch (e: IllegalArgumentException) {
            return false
        }
        val install = Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, UpdateFiles.APK_MIME)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return try {
            startActivity(install)
            true
        } catch (e: ActivityNotFoundException) {
            false
        }
    }

    /** `granted`, `denied`, or `default` (Android 13+ and not asked yet). */
    private fun permission(): String {
        if (NotificationManagerCompat.from(this).areNotificationsEnabled()) return "granted"
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED &&
            !getSharedPreferences("dshbots_push", MODE_PRIVATE).getBoolean("asked", false)) return "default"
        return "denied"
    }

    /** The services this build can take notifications from. */
    private fun channels(): List<String> =
        listOfNotNull("fcm".takeIf { FirebaseApp.getApps(this).isNotEmpty() }, "getui".takeIf { GetuiPush.configured(this) })

    /** The one that delivers; FCM again when an update of the app has no Getui any more. */
    private fun channelOf(store: PushStore): String = store.channel.takeIf { it != "getui" || GetuiPush.configured(this) } ?: "fcm"

    private fun token(store: PushStore, result: MethodChannel.Result) {
        if (channelOf(store) == "getui") {
            return GetuiPush.clientId(this) { id -> result.success(id?.let { mapOf("token" to it, "env" to "getui") }) }
        }
        // No Firebase project configured (res/values/firebase.xml): no notifications on Android.
        if (FirebaseApp.getApps(this).isEmpty()) return result.success(null)
        // No Google Play services (most phones sold in China): FCM cannot deliver anything here.
        if (GoogleApiAvailabilityLight.getInstance().isGooglePlayServicesAvailable(this) != ConnectionResult.SUCCESS) {
            return result.success(mapOf("missing" to "gms"))
        }
        FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
            val t = if (task.isSuccessful) task.result else store.token
            if (t != null) store.token = t
            result.success(t?.let { mapOf("token" to it, "env" to "fcm") })
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != PERMISSION_REQUEST) return
        getSharedPreferences("dshbots_push", MODE_PRIVATE).edit().putBoolean("asked", true).apply()
        permissionResult?.success(grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED)
        permissionResult = null
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val route = routeOf(intent) ?: return
        if (dartListens) channel?.invokeMethod("tap", route) else launchRoute = route
    }
}
