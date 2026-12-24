package com.kadaliao.dshbots

import java.io.File
import java.io.IOException

/** Path and type guards shared by `dshbots/files` (openFile) and `dshbots/update` (installUpdateApk). */
object UpdateFiles {
    const val APK_MIME = "application/vnd.android.package-archive"

    /**
     * Bot-delivered and message-referenced files must never open the system APK installer directly: with
     * REQUEST_INSTALL_PACKAGES declared for self-updates, APKs handed over in chat fall back to the share sheet.
     * Files inside `cacheDir/updates/` are also rejected from general preview.
     */
    fun isPreviewAllowed(cacheDir: File, file: File, mimeType: String?): Boolean {
        if (file.extension.equals("apk", ignoreCase = true)) return false
        if (mimeType != null && mimeType.equals(APK_MIME, ignoreCase = true)) return false
        return try {
            val updatesDir = File(cacheDir, "updates").canonicalFile
            val target = file.canonicalFile
            val prefix = updatesDir.path.trimEnd(File.separatorChar) + File.separatorChar
            target != updatesDir && !target.path.startsWith(prefix)
        } catch (_: IOException) {
            false
        }
    }

    /**
     * Only an existing regular `.apk` file whose canonical path lies directly inside `<cacheDir>/updates/` may be
     * handed to the Android package installer.
     */
    fun isInstallableUpdateApk(cacheDir: File, file: File): Boolean {
        if (!file.extension.equals("apk", ignoreCase = true)) return false
        if (!file.isFile) return false
        return try {
            val updatesDir = File(cacheDir, "updates").canonicalFile
            val target = file.canonicalFile
            val prefix = updatesDir.path.trimEnd(File.separatorChar) + File.separatorChar
            target.path.startsWith(prefix) && target.parentFile == updatesDir
        } catch (_: IOException) {
            false
        }
    }
}
