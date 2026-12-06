package dev.vela.browser.browser

import android.graphics.Bitmap
import android.net.Uri
import android.net.http.SslError
import android.webkit.SafeBrowsingResponse
import android.webkit.SslErrorHandler
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient

/**
 * Navigation, TLS and page-lifecycle policy.
 *
 * Certificate errors are always cancelled — there is no "proceed anyway" path in this browser.
 * Safe Browsing hits return the user to the previous page. Non-web schemes are handed to the OS
 * instead of being loaded inside the WebView.
 */
class BrowserWebViewClient(
    private val tab: BrowserTab,
    private val session: BrowserSession,
    private val events: BrowserEventManager,
    private val networkCapture: NetworkCaptureController,
) : WebViewClient() {

    /**
     * Whether the current document has actually painted something. WebView only calls
     * [onPageCommitVisible] when real page content is being drawn, never for its own error page,
     * which is what lets a failed request be told apart from a working page whose request failed
     * afterwards (a DNS hiccup while restoring a session, an aborted redirect, a flaky reload).
     */
    private var pageCommitted = false

    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
        return session.handleNavigation(tab, request.url)
    }

    override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
        tab.url = url ?: tab.url
        tab.loading = true
        tab.progress = 5
        pageCommitted = false
        tab.clearError()
        emitState()
    }

    /**
     * The first real frame is on screen. This is the signal the UI uses to reveal the native
     * surface, so a page never shows up as an empty white rectangle while it loads.
     */
    override fun onPageCommitVisible(view: WebView, url: String?) {
        pageCommitted = true
        if (!tab.painted) {
            tab.painted = true
            emitState()
        }
    }

    override fun onPageFinished(view: WebView, url: String?) {
        tab.url = url ?: tab.url
        tab.loading = false
        tab.progress = 100
        tab.title = view.title.orEmpty()
        if (!tab.painted) tab.painted = pageCommitted
        // A page that finished painting is not a failed page, even if a request for it failed
        // earlier (this is what used to leave a red error pip on a perfectly rendered page).
        if (pageCommitted && tab.errorKind != null) tab.clearError()
        emitState()
        session.onPageFinished(tab)
    }

    override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
        // Never proceed past a bad certificate. This handler covers both the page and its
        // subresources, though: one broken pixel host used to mark the whole tab as failed even
        // when the document itself was fine. Only the main frame is treated as a page error;
        // an insecure subresource is blocked and reported as a console warning, exactly like
        // Chrome keeps the page alive and shows a mixed-content shield.
        handler.cancel()
        val mainUrl = view.url ?: tab.url
        val isMainFrame = mainUrl.isBlank() || error.url == mainUrl || error.url == tab.url
        val host = runCatching { Uri.parse(error.url).host }.getOrNull()
        val message = SslErrors.describe(error.primaryError, host)
        if (!isMainFrame) {
            events.emit("console") {
                put("tabId", tab.id)
                put("level", "warning")
                put("message", "Blocked an insecure resource: $message")
                put("timestamp", System.currentTimeMillis())
                put("sourceUrl", nullableJson(error.url))
                put("line", null)
            }
            return
        }
        tab.setError("ssl", message, error.url)
        tab.loading = false
        emitState()
        events.emit("page:error") {
            put("tabId", tab.id)
            put("kind", "ssl")
            put("message", message)
            put("failingUrl", nullableJson(error.url))
        }
    }

    override fun onReceivedHttpError(
        view: WebView,
        request: WebResourceRequest,
        errorResponse: WebResourceResponse,
    ) {
        if (!request.isForMainFrame) return
        val message = "Server returned HTTP ${errorResponse.statusCode}"
        tab.setError("http", message, request.url?.toString())
        emitState()
        events.emit("page:error") {
            put("tabId", tab.id)
            put("kind", "http")
            put("message", message)
            put("failingUrl", nullableJson(request.url?.toString()))
        }
    }

    override fun onReceivedError(
        view: WebView,
        request: WebResourceRequest,
        error: WebResourceError,
    ) {
        if (!request.isForMainFrame) return
        val description = error.description?.toString() ?: "The page could not be loaded"
        val failingUrl = request.url?.toString()
        if (pageCommitted && !tab.loading && failingUrl == tab.url) {
            // The document is already on screen. Keep it and report the failure as a console
            // warning instead of turning a working page into an error page.
            events.emit("console") {
                put("tabId", tab.id)
                put("level", "warning")
                put("message", "Navigation failed: $description")
                put("timestamp", System.currentTimeMillis())
                put("sourceUrl", nullableJson(failingUrl))
                put("line", null)
            }
            return
        }
        tab.loading = false
        tab.setError("network", description, failingUrl)
        emitState()
        events.emit("page:error") {
            put("tabId", tab.id)
            put("kind", "network")
            put("message", description)
            put("failingUrl", nullableJson(request.url?.toString()))
        }
    }

    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
        networkCapture.record(tab.id, request)
        return null
    }

    /**
     * Called when the renderer process dies. The WebView is unusable afterwards, so it must be
     * destroyed; the React side keeps the tab and recreates it when the user reloads.
     */
    override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail?): Boolean {
        session.onRendererGone(tab.id, detail?.didCrash() ?: false)
        return true
    }

    override fun onSafeBrowsingHit(
        view: WebView,
        request: WebResourceRequest,
        threatType: Int,
        callback: SafeBrowsingResponse,
    ) {
        callback.backToSafety(true)
        val message = "Blocked by Safe Browsing (threat type $threatType)"
        tab.setError("blocked", message, request.url?.toString())
        tab.loading = false
        emitState()
        events.emit("page:error") {
            put("tabId", tab.id)
            put("kind", "blocked")
            put("message", message)
            put("failingUrl", nullableJson(request.url?.toString()))
        }
    }

    private fun emitState() {
        events.emit("tab:state") {
            put("tabId", tab.id)
            put("patch", tab.stateJson())
        }
    }
}
