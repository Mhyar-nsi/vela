package dev.vela.browser.browser

import android.annotation.SuppressLint
import android.content.Context
import android.os.Build
import android.webkit.CookieManager
import android.webkit.WebView
import com.getcapacitor.JSObject
import org.json.JSONObject

/**
 * One browser tab = one WebView plus the metadata the UI needs.
 *
 * The tab never talks to React directly; it exposes state and the session/clients emit events.
 * `destroy()` is the only place that tears a WebView down, and it guarantees the WebView is
 * detached, stopped and cleared first so the native renderer is released.
 */
class BrowserTab(
    val id: String,
    val webView: WebView,
    var settings: TabSettings,
) {
    var url: String = ""
    var title: String = ""
    var faviconUrl: String? = null
    var progress: Int = 0
    var loading: Boolean = false
    var lastActiveAt: Long = System.currentTimeMillis()
    var desktopMode: Boolean = settings.desktopMode
    /**
     * True once this WebView has painted a frame. Sticky on purpose: later in-page navigations
     * keep the already visible page on screen while the next document loads.
     */
    var painted: Boolean = false
    var errorKind: String? = null
    var errorMessage: String? = null
    var errorUrl: String? = null
    var destroyed: Boolean = false

    fun clearError() {
        errorKind = null
        errorMessage = null
        errorUrl = null
    }

    fun setError(kind: String, message: String, failingUrl: String?) {
        errorKind = kind
        errorMessage = message
        errorUrl = failingUrl
    }

    fun errorJson(): JSObject? {
        val kind = errorKind ?: return null
        return JSObject().apply {
            put("kind", kind)
            put("message", errorMessage ?: "")
            put("failingUrl", nullableJson(errorUrl))
        }
    }

    fun isSecure(): Boolean = url.startsWith("https://")

    fun stateJson(): JSObject = JSObject().apply {
        put("url", url)
        put("title", title)
        put("faviconUrl", nullableJson(faviconUrl))
        put("progress", progress)
        put("loading", loading)
        put("canGoBack", canGoBack())
        put("canGoForward", canGoForward())
        put("secure", isSecure())
        put("error", errorJson())
        put("desktopMode", desktopMode)
        put("painted", painted)
    }

    fun canGoBack(): Boolean = !destroyed && runCatching { webView.canGoBack() }.getOrDefault(false)
    fun canGoForward(): Boolean = !destroyed && runCatching { webView.canGoForward() }.getOrDefault(false)

    fun applySettings(context: Context, next: TabSettings) {
        settings = next
        desktopMode = next.desktopMode
        BrowserSettings.apply(context, webView, next)
    }

    fun load(url: String) {
        if (destroyed) return
        this.url = url
        clearError()
        webView.loadUrl(url)
    }

    fun reload() {
        if (!destroyed) webView.reload()
    }

    fun stopLoading() {
        if (!destroyed) webView.stopLoading()
    }

    fun goBack() {
        if (!destroyed) webView.goBack()
    }

    fun goForward() {
        if (!destroyed) webView.goForward()
    }

    fun clearHistory() {
        if (!destroyed) webView.clearHistory()
    }

    /** The live DOM after scripts ran. Never presented as the server's original response. */
    fun captureRenderedDom(callback: (String) -> Unit) {
        if (destroyed) {
            callback("")
            return
        }
        webView.evaluateJavascript("(function(){try{return document.documentElement.outerHTML}catch(e){return ''}})()") { value ->
            callback(Json.decodeJsString(value))
        }
    }

    /**
     * Runs a snippet from the developer console. The wrapper returns a JSON envelope so an
     * exception is reported as an exception instead of being swallowed by the bridge.
     */
    fun evaluate(code: String, callback: (String?, String?) -> Unit) {
        if (destroyed) {
            callback(null, "Tab is not available")
            return
        }
        val quoted = JSONObject.quote(code)
        val script = """
            (function(){
              try {
                var result = eval($quoted);
                if (result === undefined) return JSON.stringify({ok:true, value:'undefined'});
                if (typeof result === 'function') return JSON.stringify({ok:true, value:String(result)});
                return JSON.stringify({ok:true, value: result === null ? 'null' : JSON.stringify(result)});
              } catch (error) {
                return JSON.stringify({ok:false, error: String(error && error.stack ? error.stack : error)});
              }
            })()
        """.trimIndent()
        webView.evaluateJavascript(script) { raw ->
            val decoded = Json.decodeJsString(raw)
            try {
                val envelope = JSONObject(decoded)
                if (envelope.optBoolean("ok", false)) {
                    callback(envelope.optString("value"), null)
                } else {
                    callback(null, envelope.optString("error", "Script error"))
                }
            } catch (_: Exception) {
                callback(decoded, null)
            }
        }
    }

    /** Long-press hit test: returns the link and/or image under the touch point. */
    fun hitTest(x: Float, y: Float, callback: (JSObject) -> Unit) {
        if (destroyed) {
            callback(JSObject())
            return
        }
        val fx = String.format("%.1f", x)
        val fy = String.format("%.1f", y)
        val script = """
            (function(){
              try {
                var el = document.elementFromPoint($fx, $fy);
                var link = el ? (el.closest ? el.closest('a') : null) : null;
                var img = (el && el.tagName === 'IMG') ? el : (link ? link.querySelector('img') : null);
                return JSON.stringify({
                  url: link ? link.href : null,
                  text: link ? (link.innerText || link.getAttribute('aria-label') || null) : null,
                  imageUrl: img ? (img.currentSrc || img.src || null) : null
                });
              } catch (e) {
                return JSON.stringify({url:null,text:null,imageUrl:null});
              }
            })()
        """.trimIndent()
        webView.evaluateJavascript(script) { raw ->
            val payload = Json.decodeJsString(raw)
            val result = JSObject()
            try {
                val json = JSONObject(payload)
                if (!json.isNull("url")) result.put("url", json.getString("url"))
                if (!json.isNull("text")) result.put("text", json.getString("text"))
                if (!json.isNull("imageUrl")) result.put("imageUrl", json.getString("imageUrl"))
            } catch (_: Exception) {
                // Nothing pressable under the finger.
            }
            callback(result)
        }
    }

    /**
     * Renders the visible tab into a small JPEG for the tab switcher. Only meaningful for the
     * attached, drawn tab; callers capture before switching away.
     */
    /**
     * Preview snapshots are captured by the session, which has the activity window PixelCopy
     * needs; a WebView cannot read its own composited pixels. See [ViewSnapshot].
     */
    fun capturePreview(activity: android.app.Activity, callback: (String?, Int, Int) -> Unit) {
        if (destroyed) {
            callback(null, 0, 0)
            return
        }
        ViewSnapshot.capture(activity, webView, 480, callback)
    }

    fun cookieHeader(): String = runCatching {
        CookieManager.getInstance().getCookie(url).orEmpty()
    }.getOrDefault("")

    /**
     * Called after `onRenderProcessGone`: the renderer is already dead, so only the view is
     * released. Touching loadUrl/stopLoading on a crashed WebView can crash the app.
     */
    fun abandon() {
        if (destroyed) return
        destroyed = true
        (webView.parent as? android.view.ViewGroup)?.removeView(webView)
        runCatching { webView.destroy() }
    }

    @SuppressLint("WebViewApiAvailability")
    fun destroy() {
        if (destroyed) return
        destroyed = true
        runCatching {
            webView.stopLoading()
            webView.loadUrl("about:blank")
            webView.clearHistory()
            webView.removeAllViews()
            (webView.parent as? android.view.ViewGroup)?.removeView(webView)
            webView.destroy()
        }
    }

    fun currentWebViewVersion(context: Context): String {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return "unknown"
        return runCatching {
            android.webkit.WebView.getCurrentWebViewPackage()?.versionName ?: "unknown"
        }.getOrDefault("unknown")
    }
}
