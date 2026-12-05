package dev.vela.browser.browser

import android.os.Handler
import android.os.Looper
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import android.webkit.WebResourceRequest
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/**
 * Observes requests through `WebViewClient.shouldInterceptRequest`.
 *
 * Android WebView gives the embedding app the URL, method and *request* headers of a
 * subresource. It does not expose response headers, status codes, bodies or timings, so none of
 * those are reported. Requests are buffered and flushed at most every 400 ms to keep the bridge
 * quiet during page load.
 */
class NetworkCaptureController(private val events: BrowserEventManager) {

    @Volatile
    var enabled: Boolean = false

    private data class Entry(val tabId: String, val payload: JSObject)

    private val buffer = CopyOnWriteArrayList<Entry>()
    private val main = Handler(Looper.getMainLooper())
    private var flushScheduled = false

    private val flushRunnable = Runnable { flush() }

    fun record(tabId: String, request: WebResourceRequest) {
        if (!enabled) return
        val url = request.url?.toString() ?: return
        if (url.startsWith("data:") || url.startsWith("blob:")) return
        val headers = request.requestHeaders ?: emptyMap()
        val entry = JSObject()
        entry.put("id", UUID.randomUUID().toString())
        entry.put("url", url.take(8192))
        entry.put("method", request.method ?: "GET")
        entry.put("resourceType", inferType(url, headers["Accept"]))
        entry.put("requestHeaders", stringHeaders(headers))
        entry.put("startedAt", System.currentTimeMillis())
        entry.put("tabId", tabId)
        buffer.add(Entry(tabId, entry))
        if (buffer.size > 600) buffer.removeAt(0)
        scheduleFlush()
    }

    private fun stringHeaders(headers: Map<String, String>): JSObject {
        val json = JSObject()
        for ((name, value) in headers) json.put(name, value.take(2048))
        return json
    }

    private fun inferType(url: String, accept: String?): String {
        val path = url.substringBefore('?').lowercase()
        val acceptHeader = accept?.lowercase().orEmpty()
        return when {
            path.endsWith(".js") || path.endsWith(".mjs") -> "script"
            path.endsWith(".css") -> "stylesheet"
            path.endsWith(".png") || path.endsWith(".jpg") || path.endsWith(".jpeg") ||
                path.endsWith(".webp") || path.endsWith(".gif") || path.endsWith(".svg") ||
                path.endsWith(".avif") -> "image"
            path.endsWith(".woff") || path.endsWith(".woff2") || path.endsWith(".ttf") ||
                path.endsWith(".otf") -> "font"
            path.endsWith(".mp4") || path.endsWith(".webm") || path.endsWith(".mp3") ||
                path.endsWith(".m4a") -> "media"
            acceptHeader.contains("text/html") -> "document"
            acceptHeader.contains("application/json") || acceptHeader.contains("text/plain") -> "xhr"
            else -> "other"
        }
    }

    private fun scheduleFlush() {
        if (flushScheduled) return
        flushScheduled = true
        main.postDelayed(flushRunnable, 400)
    }

    private fun flush() {
        flushScheduled = false
        if (buffer.isEmpty()) return
        val snapshot = buffer.toList()
        buffer.clear()
        for ((tabId, entries) in snapshot.groupBy { it.tabId }) {
            val array = JSArray()
            entries.forEach { array.put(it.payload) }
            events.emit("network") {
                put("tabId", tabId)
                put("entries", array)
            }
        }
    }

    fun clear() {
        buffer.clear()
    }
}
