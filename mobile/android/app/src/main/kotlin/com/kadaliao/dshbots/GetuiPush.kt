package com.kadaliao.dshbots

import android.app.ActivityManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import com.igexin.sdk.GTIntentService
import com.igexin.sdk.PushManager
import com.igexin.sdk.PushService as GetuiService
import com.igexin.sdk.message.GTTransmitMessage
import com.xiaomi.mipush.sdk.MiPushClient
import org.json.JSONObject

/**
 * Getui, the other way notifications reach an Android phone: for those without Google services, when the person picks
 * it and agrees (lib/push/push_sheet.dart). It delivers what the relay passes on, still encrypted, over a connection
 * the app keeps open itself; nothing arrives once the system has stopped the app.
 *
 * Until then none of the SDK runs: its components are disabled in the manifest, [start] enables them and [stop]
 * disables them again. What the SDK may collect beyond what push needs is turned off before it starts.
 *
 * On a Xiaomi phone, Xiaomi's push can step in while the app is not running: the phone registers with Xiaomi, Getui
 * learns its token there (through its adapter, MiuiPushReceiver), and has Xiaomi show a notice in fixed words, which
 * PushNoticeActivity opens. It takes an agreement of its own, so whoever agreed to Getui before there was this keeps
 * Getui alone until they are asked. That they agreed is kept as its components being enabled, which the push process
 * sees too.
 */
object GetuiPush {
    private const val WAIT_MS = 20_000L
    private const val GOODBYE_MS = 3_000L

    /** Those waiting for the client id; called on the main thread. */
    private val waiting = mutableListOf<(String?) -> Unit>()

    /** Whether this build names a Getui app (android/getui.properties). */
    fun configured(context: Context): Boolean = appId(context).isNotEmpty()

    private fun appId(context: Context): String = meta(context, "GETUI_APPID")

    private fun meta(context: Context, name: String): String =
        context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA).metaData?.getString(name).orEmpty()

    private fun components(context: Context): List<ComponentName> = listOf(
        "com.getui.gtc.base.GtcProvider",
        "com.getui.gtc.GtcService",
        GetuiPushService::class.java.name,
        GetuiIntentService::class.java.name,
    ).map { ComponentName(context.packageName, it) }

    private fun xiaomiComponents(context: Context): List<ComponentName> = listOf(
        "com.xiaomi.mipush.sdk.PushMessageHandler",
        "com.xiaomi.mipush.sdk.MessageHandleService",
        "com.igexin.sdk.MiuiPushReceiver",
        "com.xiaomi.mipush.sdk.NotificationClickedActivity",
        PushNoticeActivity::class.java.name,
    ).map { ComponentName(context.packageName, it) }

    private fun enabled(context: Context, c: ComponentName): Boolean =
        context.packageManager.getComponentEnabledSetting(c) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED

    /** The app's id and key with Xiaomi; null when this is not a Xiaomi phone, or the build names none (android/getui.properties). */
    internal fun xiaomiApp(context: Context): Pair<String, String>? {
        // Getui's adapter goes by the brand as well.
        if (Build.BRAND.lowercase() !in listOf("xiaomi", "redmi")) return null
        // With a prefix in the manifest: they are digits only, which would be read as numbers.
        val (id, key) = listOf("id", "key").map { meta(context, "dshbots.xiaomi.$it").removePrefix("XM_") }
        return if (id.isEmpty() || key.isEmpty()) null else id to key
    }

    /** Whether Xiaomi shows a notice while the app is not running: null when this phone or build cannot, false until the person agrees. */
    fun xiaomi(context: Context): Boolean? = if (xiaomiApp(context) == null) null else xiaomiComponents(context).all { enabled(context, it) }

    private fun enable(context: Context, components: List<ComponentName>, on: Boolean) {
        val state = if (on) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DEFAULT
        for (c in components) {
            if (context.packageManager.getComponentEnabledSetting(c) != state) context.packageManager.setComponentEnabledSetting(c, state, PackageManager.DONT_KILL_APP)
        }
    }

    /**
     * Connects to Getui, now and whenever the app starts from here on. Again while it runs: nothing changes, except that
     * `withXiaomi` (the person has just agreed to it) adds Xiaomi's push.
     */
    fun start(context: Context, withXiaomi: Boolean = false) {
        val app = context.applicationContext
        enable(app, components(app), true)
        if (withXiaomi && xiaomiApp(app) != null) enable(app, xiaomiComponents(app), true)
        PushManager.getInstance().apply {
            // By where the person is, by which apps they have, public alerts, and sharing connections with other apps.
            setScenePush(app, false)
            setIndividuationPush(app, false)
            setEmergencyPush(app, false)
            setLinkMerge(app, false)
            setImeiEnable(app, false)
            setImsiEnable(app, false)
            setIccIdEnable(app, false)
            setSerialNumberEnable(app, false)
            setMacEnable(app, false)
            setAdvertisingIdEnable(app, false)
            setCellInfoEnable(app, false)
            setIpEnable(app, false)
            initialize(app)
            turnOnPush(app)
        }
    }

    /** Off again: says goodbye to Getui, then ends its process and disables every component. Nothing when it is off. */
    fun stop(context: Context) {
        val app = context.applicationContext
        if (components(app).none { enabled(app, it) }) return
        PushStore(app).getuiId = null
        PushManager.getInstance().turnOffPush(app)
        if (xiaomi(app) == true) app.startService(Intent(app, GetuiPushService::class.java).setAction(GetuiPushService.LEAVE_XIAOMI))
        Handler(Looper.getMainLooper()).postDelayed({
            // Picked again in the meantime.
            if (PushStore(app).channel == "getui") return@postDelayed
            app.stopService(Intent(app, GetuiPushService::class.java))
            enable(app, components(app) + xiaomiComponents(app), false)
            app.getSystemService(ActivityManager::class.java).runningAppProcesses?.filter { it.processName == "${app.packageName}:pushservice" }?.forEach { Process.killProcess(it.pid) }
        }, GOODBYE_MS)
    }

    /** This phone's id with Getui (its device token), or null when none came in time. */
    fun clientId(context: Context, done: (String?) -> Unit) {
        val known = PushManager.getInstance().getClientid(context.applicationContext)?.takeIf { it.isNotEmpty() } ?: PushStore(context).getuiId
        if (known != null) return done(known)
        waiting.add(done)
        Handler(Looper.getMainLooper()).postDelayed({ if (waiting.remove(done)) done(null) }, WAIT_MS)
    }

    internal fun arrived(id: String) {
        val all = waiting.toList()
        waiting.clear()
        all.forEach { it(id) }
    }
}

/**
 * Getui's connection, in a process of its own (`:pushservice`). The phone registers with Xiaomi here too: the answer
 * comes to this process, and Xiaomi's SDK takes it only where it asked.
 */
class GetuiPushService : GetuiService() {
    companion object {
        const val LEAVE_XIAOMI = "dshbots.leaveXiaomi"
    }

    private var askedXiaomi = false

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == LEAVE_XIAOMI) {
            askedXiaomi = false
            MiPushClient.unregisterPush(applicationContext)
            return START_NOT_STICKY
        }
        if (!askedXiaomi && GetuiPush.xiaomi(this) == true) {
            askedXiaomi = true
            GetuiPush.xiaomiApp(this)?.let { (id, key) -> MiPushClient.registerPush(applicationContext, id, key) }
        }
        return super.onStartCommand(intent, flags, startId)
    }
}

/** What Getui hands the app, on the main thread. */
class GetuiIntentService : GTIntentService() {
    override fun onReceiveClientId(context: Context, id: String?) {
        if (id.isNullOrEmpty()) return
        PushStore(context).getuiId = id
        GetuiPush.arrived(id)
    }

    override fun onReceiveMessageData(context: Context, message: GTTransmitMessage) {
        val data = try {
            JSONObject(String(message.payload ?: return, Charsets.UTF_8))
        } catch (ex: Exception) {
            return
        }
        val e = data.optString("e")
        val s = data.optString("s")
        if (e.isNotEmpty() && s.isNotEmpty()) PushService.show(this, e, s)
    }
}
