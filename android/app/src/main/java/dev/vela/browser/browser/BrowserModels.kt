package dev.vela.browser.browser

import com.getcapacitor.JSObject

/**
 * Native counterparts of the TypeScript contract in `src/schemas/native.ts`.
 *
 * The React side validates before sending and after receiving; these parsers are deliberately
 * lenient about *missing optional* values and strict about required ones, so a partial payload
 * fails the call instead of leaving a half-configured WebView behind.
 */

data class ViewRect(val x: Int, val y: Int, val width: Int, val height: Int) {
    val isEmpty: Boolean get() = width <= 0 || height <= 0

    companion object {
        fun from(json: JSObject?): ViewRect {
            if (json == null) return ViewRect(0, 0, 0, 0)
            return ViewRect(
                x = json.optInt("x", 0).coerceAtLeast(0),
                y = json.optInt("y", 0).coerceAtLeast(0),
                width = json.optInt("width", 0).coerceAtLeast(0),
                height = json.optInt("height", 0).coerceAtLeast(0),
            )
        }
    }
}

enum class MixedContentPolicy {
    BLOCK,
    COMPATIBILITY,
    ALLOW;

    companion object {
        fun from(raw: String?): MixedContentPolicy = when (raw) {
            "compatibility" -> COMPATIBILITY
            "allow" -> ALLOW
            else -> BLOCK
        }
    }
}

data class TabSettings(
    val javaScriptEnabled: Boolean = true,
    val desktopMode: Boolean = false,
    val userAgent: String? = null,
    val mixedContentPolicy: MixedContentPolicy = MixedContentPolicy.BLOCK,
    val safeBrowsingEnabled: Boolean = true,
    val thirdPartyCookiesEnabled: Boolean = false,
    val saveFormData: Boolean = false,
    val textZoom: Int = 100,
    val allowCleartext: Boolean = false,
) {
    companion object {
        fun fromJson(json: JSObject): TabSettings {
            val userAgent = if (json.isNull("userAgent")) null else json.optString("userAgent").takeIf { it.isNotBlank() }
            return TabSettings(
                javaScriptEnabled = json.optBoolean("javaScriptEnabled", true),
                desktopMode = json.optBoolean("desktopMode", false),
                userAgent = userAgent,
                mixedContentPolicy = MixedContentPolicy.from(json.optString("mixedContentPolicy")),
                safeBrowsingEnabled = json.optBoolean("safeBrowsingEnabled", true),
                thirdPartyCookiesEnabled = json.optBoolean("thirdPartyCookiesEnabled", false),
                saveFormData = json.optBoolean("saveFormData", false),
                textZoom = json.optInt("textZoom", 100).coerceIn(50, 200),
                allowCleartext = json.optBoolean("allowCleartext", false),
            )
        }
    }
}

/** A download the page asked for, before DownloadManager assigns an id. */
data class DownloadRequest(
    val url: String,
    val userAgent: String?,
    val contentDisposition: String?,
    val mimeType: String?,
    val tabId: String?,
)

/** Where a saved file ended up, for display in the UI. */
data class SavedFile(val label: String, val uri: String)

/** Small JSON helpers shared by the native classes. */
internal object Json {
    /** Decodes a value returned by `WebView.evaluateJavascript` (a JSON literal). */
    fun decodeJsString(raw: String?): String {
        if (raw == null || raw == "null") return ""
        return try {
            JSObject("{\"v\":$raw}").getString("v") ?: ""
        } catch (_: Exception) {
            raw.trim('"')
        }
    }
}

/** Sends a real JSON null instead of the string "null". */
internal fun nullableJson(value: String?): Any = value ?: org.json.JSONObject.NULL
