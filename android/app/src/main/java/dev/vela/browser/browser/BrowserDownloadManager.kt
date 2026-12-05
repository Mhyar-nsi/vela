package dev.vela.browser.browser

import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Environment
import android.webkit.CookieManager
import android.webkit.MimeTypeMap
import android.webkit.URLUtil
import androidx.core.content.FileProvider
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

/**
 * Resumable downloads.
 *
 * Android's system DownloadManager cannot pause a transfer, so the browser owns the bytes here:
 * one thread per transfer, HTTP Range requests for resume, and a persisted record per download.
 * Pausing closes the connection and keeps the partial file; resuming reopens it with
 * `Range: bytes=<received>-`. Files live in app-specific external storage, so no storage
 * permission is needed and scoped storage is respected.
 *
 * Limitations, stated in the UI as well: transfers do not continue after the process is killed
 * (a restarted record is shown as paused), and a server that ignores Range restarts from zero.
 */
class BrowserDownloadManager(private val context: Context, private val events: BrowserEventManager) {

    private data class Record(
        val id: String,
        val url: String,
        var fileName: String,
        var mimeType: String?,
        var bytesDownloaded: Long,
        var bytesTotal: Long,
        var status: String,
        var reason: String?,
        var localUri: String?,
        val startedAt: Long,
        val tabId: String?,
        var userAgent: String?,
    ) {
        fun toJson(): JSObject = JSObject().apply {
            put("id", id)
            put("url", url)
            put("fileName", fileName)
            put("mimeType", nullableJson(mimeType))
            put("bytesDownloaded", bytesDownloaded)
            put("bytesTotal", bytesTotal)
            put("status", status)
            put("reason", nullableJson(reason))
            put("localUri", nullableJson(localUri))
            put("startedAt", startedAt)
            put("tabId", nullableJson(tabId))
        }

        fun toStoredJson(): JSONObject = JSONObject().apply {
            put("id", id)
            put("url", url)
            put("fileName", fileName)
            put("mimeType", mimeType ?: JSONObject.NULL)
            put("bytesDownloaded", bytesDownloaded)
            put("bytesTotal", bytesTotal)
            put("status", status)
            put("reason", reason ?: JSONObject.NULL)
            put("localUri", localUri ?: JSONObject.NULL)
            put("startedAt", startedAt)
            put("tabId", tabId ?: JSONObject.NULL)
            put("userAgent", userAgent ?: JSONObject.NULL)
        }

        companion object {
            fun fromStored(json: JSONObject): Record = Record(
                id = json.optString("id"),
                url = json.optString("url"),
                fileName = json.optString("fileName"),
                mimeType = json.optString("mimeType").takeIf { it.isNotBlank() && it != "null" },
                bytesDownloaded = json.optLong("bytesDownloaded", 0),
                bytesTotal = json.optLong("bytesTotal", 0),
                status = json.optString("status", "paused"),
                reason = json.optString("reason").takeIf { it.isNotBlank() && it != "null" },
                localUri = json.optString("localUri").takeIf { it.isNotBlank() && it != "null" },
                startedAt = json.optLong("startedAt", System.currentTimeMillis()),
                tabId = json.optString("tabId").takeIf { it.isNotBlank() && it != "null" },
                userAgent = json.optString("userAgent").takeIf { it.isNotBlank() && it != "null" },
            )
        }
    }

    private val lock = Any()
    private val records = LinkedHashMap<String, Record>()
    private val connections = HashMap<String, HttpURLConnection>()

    init {
        restore()
    }

    fun register() {
        // No receivers: transfers are owned by this process, so there is nothing outside to hear.
    }

    fun unregister() {
        synchronized(lock) {
            connections.values.forEach { runCatching { it.disconnect() } }
            connections.clear()
        }
    }

    fun start(request: DownloadRequest): JSObject {
        val fileName = FileNames.sanitise(
            URLUtil.guessFileName(request.url, request.contentDisposition, request.mimeType),
            "download",
        )
        val mime = request.mimeType?.takeIf { it.isNotBlank() } ?: guessMime(fileName)
        val record = Record(
            id = "dl_${UUID.randomUUID()}",
            url = request.url,
            fileName = availableName(fileName),
            mimeType = mime,
            bytesDownloaded = 0,
            bytesTotal = 0,
            status = "pending",
            reason = null,
            localUri = null,
            startedAt = System.currentTimeMillis(),
            tabId = request.tabId,
            userAgent = request.userAgent,
        )
        synchronized(lock) { records[record.id] = record }
        persist()
        emitRecord(record)
        begin(record)
        return record.toJson()
    }

    fun retry(url: String, fileName: String?, mimeType: String?, userAgent: String?): JSObject =
        start(
            DownloadRequest(
                url = url,
                userAgent = userAgent,
                contentDisposition = fileName?.let { "attachment; filename=\"$it\"" },
                mimeType = mimeType,
                tabId = null,
            ),
        )

    fun list(): JSArray {
        val array = JSArray()
        synchronized(lock) {
            for (record in records.values) array.put(record.toJson())
        }
        return array
    }

    fun pause(id: String) {
        val record = find(id) ?: return
        synchronized(lock) {
            if (record.status != "running" && record.status != "pending") return
            record.status = "paused"
            record.reason = "Paused"
            connections.remove(id)?.let { runCatching { it.disconnect() } }
        }
        persist()
        emitRecord(record)
        emitEvent(record)
    }

    fun resume(id: String) {
        val record = find(id) ?: return
        if (record.status == "successful" || record.status == "running") return
        synchronized(lock) {
            record.status = "pending"
            record.reason = null
        }
        emitRecord(record)
        begin(record)
    }

    fun cancel(id: String) {
        val record = find(id) ?: return
        synchronized(lock) {
            record.status = "canceled"
            record.reason = "Canceled"
            connections.remove(id)?.let { runCatching { it.disconnect() } }
        }
        fileFor(record).delete()
        persist()
        emitRecord(record)
        emitEvent(record)
    }

    fun remove(id: String) {
        val record = find(id) ?: return
        synchronized(lock) {
            record.status = "canceled"
            connections.remove(id)?.let { runCatching { it.disconnect() } }
            records.remove(id)
        }
        fileFor(record).delete()
        persist()
        emitEvent(record)
    }

    fun open(id: String): Boolean {
        val record = find(id) ?: return false
        val file = fileFor(record)
        if (!file.exists()) return false
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uriFor(file), record.mimeType ?: "*/*")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return runCatching {
            context.startActivity(intent)
            true
        }.getOrDefault(false)
    }

    fun share(id: String): Boolean {
        val record = find(id) ?: return false
        val file = fileFor(record)
        if (!file.exists()) return false
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = record.mimeType ?: "*/*"
            putExtra(Intent.EXTRA_STREAM, uriFor(file))
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        return runCatching {
            context.startActivity(Intent.createChooser(intent, record.fileName))
            true
        }.getOrDefault(false)
    }

    /* ---------------------------------------------------------------- */

    private fun begin(record: Record) {
        val thread = Thread({ transfer(record) }, "vela-download-${record.id}")
        thread.isDaemon = true
        synchronized(lock) { connections[record.id]?.let { runCatching { it.disconnect() } } }
        thread.start()
    }

    private fun transfer(record: Record) {
        val file = fileFor(record)
        val existing = if (file.exists()) file.length() else 0L
        var connection: HttpURLConnection? = null
        try {
            connection = (URL(record.url).openConnection() as HttpURLConnection).apply {
                connectTimeout = 20_000
                readTimeout = 30_000
                instanceFollowRedirects = true
                setRequestProperty(
                    "User-Agent",
                    record.userAgent?.takeIf { it.isNotBlank() } ?: BrowserSettings.currentUserAgent(null),
                )
                setRequestProperty("Accept", "*/*")
                CookieManager.getInstance().getCookie(record.url)?.takeIf { it.isNotBlank() }?.let {
                    setRequestProperty("Cookie", it)
                }
                if (existing > 0) setRequestProperty("Range", "bytes=$existing-")
            }
            synchronized(lock) {
                if (record.status == "paused" || record.status == "canceled") return
                connections[record.id] = connection
                record.status = "running"
            }
            emitRecord(record)

            val code = connection.responseCode
            if (code !in 200..299) {
                fail(record, "Server returned HTTP $code")
                return
            }
            val append = code == 206 && existing > 0
            val startAt = if (append) existing else 0L
            val declared = connection.contentLengthLong
            synchronized(lock) {
                record.bytesDownloaded = startAt
                record.bytesTotal = if (declared > 0) startAt + declared else if (append) 0 else 0
            }
            val output = FileOutputStream(file, append)
            output.use { stream ->
                connection.inputStream.use { input ->
                    val buffer = ByteArray(64 * 1024)
                    var lastEmit = 0L
                    while (true) {
                        if (record.status != "running") return
                        val read = input.read(buffer)
                        if (read <= 0) break
                        stream.write(buffer, 0, read)
                        synchronized(lock) { record.bytesDownloaded += read }
                        val now = System.currentTimeMillis()
                        if (now - lastEmit > 250) {
                            lastEmit = now
                            emitRecord(record)
                        }
                    }
                    stream.flush()
                }
            }
            if (record.status == "running") {
                synchronized(lock) {
                    record.status = "successful"
                    record.reason = null
                    record.bytesTotal = maxOf(record.bytesTotal, record.bytesDownloaded)
                    record.localUri = uriFor(file).toString()
                }
                persist()
                emitRecord(record)
                emitEvent(record)
            }
        } catch (error: Exception) {
            if (record.status == "running") {
                fail(record, error.message ?: "The download failed")
            }
        } finally {
            synchronized(lock) { connections.remove(record.id) }
            runCatching { connection?.disconnect() }
        }
    }

    private fun fail(record: Record, reason: String) {
        synchronized(lock) {
            record.status = "failed"
            record.reason = reason
        }
        persist()
        emitRecord(record)
        emitEvent(record)
    }

    private fun emitRecord(record: Record) {
        events.emit("download") { put("record", record.toJson()) }
    }

    private fun emitEvent(record: Record) {
        events.emit("download:event") {
            put("id", record.id)
            put("status", record.status)
            put("reason", nullableJson(record.reason))
            put("fileName", record.fileName)
            put("localUri", nullableJson(record.localUri))
        }
    }

    private fun find(id: String): Record? = synchronized(lock) { records[id] }

    private fun directory(): File {
        val target = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)
            ?: File(context.filesDir, "downloads")
        if (!target.exists()) target.mkdirs()
        return target
    }

    private fun fileFor(record: Record): File = File(directory(), record.fileName)

    private fun uriFor(file: File): Uri =
        FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)

    private fun availableName(desired: String): String {
        var candidate = desired
        var counter = 1
        while (File(directory(), candidate).exists()) {
            val base = desired.substringBeforeLast('.', desired)
            val extension = desired.substringAfterLast('.', "")
            candidate = if (extension.isEmpty()) "$base ($counter)" else "$base ($counter).$extension"
            counter += 1
            if (counter > 500) return "$base-${System.currentTimeMillis()}"
        }
        return candidate
    }

    private fun guessMime(fileName: String): String {
        val extension = fileName.substringAfterLast('.', "").lowercase()
        return MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension)
            ?: "application/octet-stream"
    }

    private fun persist() {
        val array = JSONArray()
        synchronized(lock) {
            for (record in records.values) array.put(record.toStoredJson())
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_RECORDS, array.toString())
            .apply()
    }

    private fun restore() {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_RECORDS, null) ?: return
        runCatching {
            val array = JSONArray(raw)
            for (index in 0 until array.length()) {
                val record = Record.fromStored(array.getJSONObject(index))
                // A transfer cannot survive process death; show it as resumable instead of lying.
                if (record.status == "running" || record.status == "pending") {
                    record.status = "paused"
                    record.reason = "Interrupted"
                }
                if (record.id.isNotBlank()) records[record.id] = record
            }
        }
    }

    companion object {
        private const val PREFS = "vela_downloads"
        private const val KEY_RECORDS = "records"

        @Suppress("unused")
        private const val SYSTEM_NOTIFICATION_VISIBILITY = DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED
    }
}
