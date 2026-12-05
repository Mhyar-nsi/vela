package dev.vela.browser.browser

import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import java.io.File
import java.io.IOException

/**
 * Saves an in-memory document to user-visible Downloads.
 *
 * On API 29+ this goes through MediaStore with the pending flag, which is the scoped-storage
 * compliant path. On API 26–28 it writes to app-specific external storage, which needs no
 * permission; the file is reachable through the app's FileProvider.
 */
object FileExporter {

    fun save(context: Context, fileName: String, content: String): SavedFile {
        val safeName = sanitise(fileName)
        val bytes = content.toByteArray(Charsets.UTF_8)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val resolver = context.contentResolver
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                put(MediaStore.Downloads.MIME_TYPE, "text/html")
                put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/Vela")
                put(MediaStore.Downloads.IS_PENDING, 1)
            }
            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: throw IOException("Could not create the download entry")
            try {
                resolver.openOutputStream(uri)?.use { it.write(bytes) }
                    ?: throw IOException("Could not open the download for writing")
                values.clear()
                values.put(MediaStore.Downloads.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
            } catch (error: Exception) {
                runCatching { resolver.delete(uri, null, null) }
                throw error
            }
            return SavedFile("Downloads/Vela/$safeName", uri.toString())
        }

        val directory = File(context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "Vela")
        if (!directory.exists() && !directory.mkdirs()) {
            throw IOException("Could not create the download directory")
        }
        val file = File(directory, safeName)
        file.writeBytes(bytes)
        return SavedFile(file.absolutePath, file.absolutePath)
    }

    private fun sanitise(name: String): String = FileNames.sanitise(name, "page.html")
}
