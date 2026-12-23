package com.kadaliao.dshbots

import java.io.File
import java.nio.file.Files
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class UpdateFilesTest {
    private fun tempCache(): File = Files.createTempDirectory("dshbots-cache-").toFile().apply { deleteOnExit() }

    @Test
    fun previewBlocksApksAndUpdatesFolder() {
        val cache = tempCache()
        val delivered = File(cache, "delivered/s1-0-0").apply { mkdirs() }
        val referenced = File(cache, "referenced/abc").apply { mkdirs() }
        val updates = File(cache, "updates").apply { mkdirs() }

        val deliveredApk = File(delivered, "evil.apk").apply { writeText("apk") }
        val upperApk = File(referenced, "APP.APK").apply { writeText("apk") }
        val disguisedApk = File(delivered, "payload.bin").apply { writeText("apk") }
        val updatePdf = File(updates, "notes.pdf").apply { writeText("pdf") }
        val deliveredPdf = File(delivered, "report.pdf").apply { writeText("pdf") }
        val referencedDoc = File(referenced, "spec.docx").apply { writeText("doc") }

        assertFalse(UpdateFiles.isPreviewAllowed(cache, deliveredApk, null))
        assertFalse(UpdateFiles.isPreviewAllowed(cache, deliveredApk, UpdateFiles.APK_MIME))
        assertFalse(UpdateFiles.isPreviewAllowed(cache, upperApk, null))
        assertFalse(UpdateFiles.isPreviewAllowed(cache, disguisedApk, UpdateFiles.APK_MIME))
        assertFalse(UpdateFiles.isPreviewAllowed(cache, updatePdf, "application/pdf"))

        assertTrue(UpdateFiles.isPreviewAllowed(cache, deliveredPdf, "application/pdf"))
        assertTrue(UpdateFiles.isPreviewAllowed(cache, referencedDoc, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"))
    }

    @Test
    fun installAcceptsOnlyDirectRegularApkInsideUpdates() {
        val cache = tempCache()
        val updates = File(cache, "updates").apply { mkdirs() }
        val delivered = File(cache, "delivered").apply { mkdirs() }
        val nested = File(updates, "nested").apply { mkdirs() }

        val validApk = File(updates, "DSH-Bots-1.0.3.apk").apply { writeText("apk") }
        val partFile = File(updates, "DSH-Bots-1.0.3.apk.part").apply { writeText("part") }
        val missingApk = File(updates, "missing.apk")
        val dirNamedApk = File(updates, "folder.apk").apply { mkdirs() }
        val deliveredApk = File(delivered, "bot.apk").apply { writeText("apk") }
        val traversalApk = File(updates, "../delivered/bot.apk")
        val nestedApk = File(nested, "deep.apk").apply { writeText("apk") }
        val symlinkApk = File(updates, "link.apk")
        Files.createSymbolicLink(symlinkApk.toPath(), deliveredApk.toPath())

        assertTrue(UpdateFiles.isInstallableUpdateApk(cache, validApk))

        assertFalse(UpdateFiles.isInstallableUpdateApk(cache, partFile))
        assertFalse(UpdateFiles.isInstallableUpdateApk(cache, missingApk))
        assertFalse(UpdateFiles.isInstallableUpdateApk(cache, dirNamedApk))
        assertFalse(UpdateFiles.isInstallableUpdateApk(cache, deliveredApk))
        assertFalse(UpdateFiles.isInstallableUpdateApk(cache, traversalApk))
        assertFalse(UpdateFiles.isInstallableUpdateApk(cache, nestedApk))
        assertFalse(UpdateFiles.isInstallableUpdateApk(cache, symlinkApk))
    }
}
