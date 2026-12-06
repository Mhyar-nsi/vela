package dev.vela.browser.browser

import android.content.ActivityNotFoundException
import android.content.ComponentCallbacks2
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewRenderProcessClient
import com.getcapacitor.JSObject
import java.util.UUID

/**
 * Owns the tab map, the active tab and the WebView lifecycle.
 *
 * Memory strategy:
 * - only the active tab is attached to the view host, so only it composites frames;
 * - inactive tabs are paused (timers throttled) and, beyond the live limit or under memory
 *   pressure, destroyed entirely — React keeps the URL and recreates the WebView on demand;
 * - a tab whose renderer crashed is never touched again, only released.
 *
 * The active tab is never destroyed by the session; only an explicit close or a renderer crash
 * can remove it.
 */
private val APP_BACKGROUND = Color.parseColor("#080A0D")

class BrowserSession(
    private val activity: AppCompatActivity,
    private val events: BrowserEventManager,
    private val viewHost: BrowserViewHost,
    private val downloads: BrowserDownloadManager,
    private val permissions: BrowserPermissionManager,
    private val fileChooser: BrowserFileChooser,
    private val networkCapture: NetworkCaptureController,
    val isPrivate: Boolean,
    private val consoleEnabled: () -> Boolean,
) {

    private val tabs = LinkedHashMap<String, BrowserTab>()
    private var fullscreenContainer: FrameLayout? = null
    private var fullscreenCallback: WebChromeClient.CustomViewCallback? = null
    private var fullscreenTabId: String? = null
    private var viewportBeforeFullscreen: Pair<Boolean, ViewRect>? = null

    var activeTabId: String? = null
        private set

    fun find(tabId: String): BrowserTab? = tabs[tabId]

    fun activeTab(): BrowserTab? = activeTabId?.let { tabs[it] }

    fun tabCount(): Int = tabs.size

    fun createTab(tabId: String, url: String, settings: TabSettings, activate: Boolean): BrowserTab {
        tabs[tabId]?.let { existing ->
            if (activate) activate(tabId)
            return existing
        }
        val tab = buildTab(tabId, settings)
        tabs[tabId] = tab
        events.emit("tab:created") {
            put("tabId", tabId)
            put("isPrivate", isPrivate)
        }
        if (activate) {
            activate(tabId)
        } else {
            tab.webView.onPause()
        }
        if (url.isNotBlank()) tab.load(url)
        return tab
    }

    fun activate(tabId: String) {
        val tab = tabs[tabId] ?: return
        activeTabId = tabId
        tab.lastActiveAt = System.currentTimeMillis()
        for (other in tabs.values) {
            if (other.id != tabId) other.webView.onPause()
        }
        viewHost.attach(tab.webView)
        viewHost.bringToFront()
        tab.webView.onResume()
        events.emit("tab:activated") { put("tabId", tabId) }
        events.emit("tab:state") {
            put("tabId", tabId)
            put("patch", tab.stateJson())
        }
    }

    fun close(tabId: String, reason: String = "user") {
        if (fullscreenTabId == tabId) exitFullscreen()
        val tab = tabs.remove(tabId) ?: return
        viewHost.detach(tab.webView)
        tab.destroy()
        if (activeTabId == tabId) activeTabId = null
        events.emit("tab:closed") {
            put("tabId", tabId)
            put("reason", reason)
        }
    }

    fun closeAll() {
        exitFullscreen()
        for (tabId in tabs.keys.toList()) {
            val tab = tabs.remove(tabId) ?: continue
            viewHost.detach(tab.webView)
            tab.destroy()
        }
        activeTabId = null
    }

    fun closeByWebView(webView: WebView) {
        val tab = tabs.values.firstOrNull { it.webView === webView } ?: return
        close(tab.id)
    }

    /** Releases a tab's WebView but keeps the tab in React (URL/title), which recreates it. */
    fun suspend(tabId: String) {
        // Never suspend the active tab: removing it from the map while it stays active left the
        // session pointing at a tab that no longer existed.
        if (activeTabId == tabId) return
        val tab = tabs.remove(tabId) ?: return
        if (fullscreenTabId == tabId) exitFullscreen()
        viewHost.detach(tab.webView)
        tab.destroy()
        events.emit("tab:suspended") { put("tabId", tabId) }
    }

    fun suspendInactive() {
        for (tab in tabs.values.filter { it.id != activeTabId }) {
            suspend(tab.id)
        }
    }

    fun navigate(tabId: String, url: String) {
        tabs[tabId]?.load(url)
    }

    fun reload(tabId: String) {
        tabs[tabId]?.reload()
    }

    fun stopLoading(tabId: String) {
        tabs[tabId]?.stopLoading()
    }

    fun goBack(tabId: String) {
        tabs[tabId]?.goBack()
    }

    fun goForward(tabId: String) {
        tabs[tabId]?.goForward()
    }

    fun updateSettings(tabId: String, settings: TabSettings) {
        tabs[tabId]?.applySettings(activity, settings)
    }

    fun setViewport(visible: Boolean, rect: ViewRect) {
        // While a page owns a fullscreen video surface the browser WebView must stay out of the
        // way. React keeps reporting the reserved rectangle on rotation and resize; ignoring
        // those requests is what stops the page from painting back over the player.
        if (visible && isFullscreen()) {
            viewHost.setViewport(false, ViewRect(0, 0, 0, 0))
            return
        }
        viewHost.setViewport(visible, rect)
        if (visible) viewHost.bringToFront()
    }

    fun isFullscreen(): Boolean = fullscreenContainer != null

    fun setSafeBrowsing(enabled: Boolean) {
        for (tab in tabs.values) {
            tab.applySettings(activity, tab.settings.copy(safeBrowsingEnabled = enabled))
        }
    }

    fun clearCacheAll() {
        val view = activeTab()?.webView ?: tabs.values.firstOrNull()?.webView
        if (view != null) {
            view.clearCache(true)
            return
        }
        // No tab alive: a short-lived WebView is the only way to reach the cache API.
        val temporary = WebView(activity)
        temporary.clearCache(true)
        temporary.destroy()
    }

    fun onPageFinished(tab: BrowserTab) {
        tab.loading = false
        tab.progress = 100
        tab.lastActiveAt = System.currentTimeMillis()
    }

    /**
     * Main-frame navigation policy. Returns true when the WebView should *not* load the URL.
     */
    fun handleNavigation(tab: BrowserTab, uri: Uri?): Boolean {
        if (uri == null) return false
        val scheme = uri.scheme?.lowercase() ?: return false

        if (scheme == "about") return false

        if (scheme == "http" || scheme == "https") {
            if (scheme == "http" && !tab.settings.allowCleartext) {
                val message = "Insecure HTTP is disabled. Enable it in Settings to load this page."
                tab.loading = false
                tab.setError("blocked", message, uri.toString())
                events.emit("page:error") {
                    put("tabId", tab.id)
                    put("kind", "blocked")
                    put("message", message)
                    put("failingUrl", uri.toString())
                }
                events.emit("tab:state") {
                    put("tabId", tab.id)
                    put("patch", tab.stateJson())
                }
                return true
            }
            tab.url = uri.toString()
            return false
        }

        if (scheme == "javascript" || scheme == "data" || scheme == "file" || scheme == "content" || scheme == "blob") {
            // Never let a page navigate the browser into app-private or script URLs.
            return true
        }

        return openExternal(uri, tab.id)
    }

    /** Hands a non-web scheme to the OS. Returns true (the WebView must not handle it). */
    fun openExternal(uri: Uri, tabId: String? = null): Boolean {
        val intent = when (uri.scheme) {
            "intent" -> runCatching { Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME) }.getOrNull()
            else -> Intent(Intent.ACTION_VIEW, uri)
        }
        if (intent == null) {
            reportExternalFailure(tabId, uri, null)
            return true
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return try {
            activity.startActivity(intent)
            true
        } catch (error: ActivityNotFoundException) {
            reportExternalFailure(tabId, uri, error)
            true
        } catch (error: SecurityException) {
            reportExternalFailure(tabId, uri, error)
            true
        }
    }

    private fun reportExternalFailure(tabId: String?, uri: Uri, error: Exception?) {
        if (tabId == null) return
        events.emit("page:error") {
            put("tabId", tabId)
            put("kind", "blocked")
            put("message", error?.message ?: "No app can open ${uri.scheme}: links")
            put("failingUrl", uri.toString())
        }
    }

    fun createPopupTab(parent: BrowserTab, userGesture: Boolean, result: android.os.Message): Boolean {
        if (!userGesture) return false
        val transport = result.obj as? WebView.WebViewTransport ?: return false
        val id = "tab_${UUID.randomUUID().toString().replace("-", "").take(18)}"
        val tab = buildTab(id, parent.settings)
        tabs[id] = tab
        transport.webView = tab.webView
        result.sendToTarget()
        events.emit("tab:created") {
            put("tabId", id)
            put("isPrivate", isPrivate)
        }
        activate(id)
        return true
    }

    /**
     * Shows a page-owned fullscreen surface (normally a video), with a native exit button.
     *
     * Replacing a previous request without notifying the page avoids a feedback loop: some
     * players re-request fullscreen when their surface is rebuilt, and answering the *old*
     * callback would immediately ask them to leave again.
     */
    fun enterFullscreen(
        tab: BrowserTab,
        view: View,
        callback: WebChromeClient.CustomViewCallback,
    ) {
        dismissFullscreen(notifyPage = false)
        fullscreenTabId = tab.id
        fullscreenCallback = callback
        if (viewportBeforeFullscreen == null) {
            viewportBeforeFullscreen = Pair(viewHost.isShowing(), viewHost.currentRect())
        }
        setViewport(false, ViewRect(0, 0, 0, 0))

        val container = FrameLayout(activity).apply {
            setBackgroundColor(Color.BLACK)
            isClickable = true
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
        }
        container.addView(
            view,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            ),
        )
        container.addView(exitButton())
        val content = activity.findViewById<ViewGroup>(android.R.id.content)
        content.addView(container)
        container.bringToFront()
        fullscreenContainer = container
        events.emit("page:fullscreen") { put("active", true) }
    }

    /** Leaves fullscreen, restoring the rectangle the page had before it took over. */
    fun exitFullscreen() {
        if (!isFullscreen()) return
        dismissFullscreen(notifyPage = true)
        fullscreenTabId = null
        val restore = viewportBeforeFullscreen
        viewportBeforeFullscreen = null
        if (restore != null && restore.first && !restore.second.isEmpty) {
            viewHost.setViewport(true, restore.second)
            viewHost.bringToFront()
        }
        events.emit("page:fullscreen") { put("active", false) }
    }

    private fun dismissFullscreen(notifyPage: Boolean) {
        val container = fullscreenContainer
        fullscreenContainer = null
        if (container != null) (container.parent as? ViewGroup)?.removeView(container)
        val callback = fullscreenCallback
        fullscreenCallback = null
        if (notifyPage && callback != null) runCatching { callback.onCustomViewHidden() }
    }

    /** Always-visible way out: a player that never calls onHideCustomView cannot trap the app. */
    private fun exitButton(): View {
        val density = activity.resources.displayMetrics.density
        val size = (44 * density).toInt()
        val insets = viewHost.systemBarInsets()
        val button = TextView(activity).apply {
            text = "\u2715"
            contentDescription = "Exit full screen"
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)
            textSize = 20f
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(0x99000000.toInt())
                setStroke((1 * density).toInt(), 0x59FFFFFF)
            }
            setOnClickListener { exitFullscreen() }
        }
        button.layoutParams = FrameLayout.LayoutParams(size, size).apply {
            gravity = Gravity.TOP or Gravity.END
            topMargin = insets[1] + (10 * density).toInt()
            rightMargin = (12 * density).toInt()
        }
        return button
    }

    fun onRendererGone(tabId: String, crashed: Boolean) {
        val tab = tabs.remove(tabId) ?: return
        viewHost.detach(tab.webView)
        tab.abandon()
        if (activeTabId == tabId) activeTabId = null
        events.emit("tab:renderer") {
            put("tabId", tabId)
            put("state", "gone")
        }
    }

    fun trimMemory(level: Int) {
        if (level < ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW) return
        for (tab in tabs.values.filter { it.id != activeTabId }) {
            suspend(tab.id)
        }
    }

    fun destroyAll() {
        exitFullscreen()
        closeAll()
    }

    private fun buildTab(tabId: String, settings: TabSettings): BrowserTab {
        val webView = WebView(activity)
        webView.layoutParams = FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT,
        )
        // A brand-dark canvas instead of white: a freshly created WebView used to paint a full
        // white rectangle for a frame, which read as a blank page right after tapping on home.
        webView.setBackgroundColor(APP_BACKGROUND)
        // Chromium draws a bright stretch glow when a page is pulled past its edge. It looked
        // like a light leaking from the top of the screen, so the effect is disabled entirely.
        webView.overScrollMode = View.OVER_SCROLL_NEVER
        webView.isVerticalScrollBarEnabled = false
        webView.isHorizontalScrollBarEnabled = false

        val tab = BrowserTab(tabId, webView, settings)
        BrowserSettings.apply(activity, webView, settings)
        webView.webViewClient = BrowserWebViewClient(tab, this, events, networkCapture)
        webView.webChromeClient = BrowserChromeClient(
            tab = tab,
            session = this,
            events = events,
            permissions = permissions,
            fileChooser = fileChooser,
            consoleEnabled = consoleEnabled,
        )
        webView.setDownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
            val record = downloads.start(
                DownloadRequest(url, userAgent, contentDisposition, mimeType, tab.id),
            )
            events.emit("download") { put("record", record) }
        }
        attachLongPress(tab)
        installRendererClient(tab)
        return tab
    }

    private fun attachLongPress(tab: BrowserTab) {
        var downX = 0f
        var downY = 0f
        tab.webView.setOnTouchListener { _, event ->
            if (event.actionMasked == MotionEvent.ACTION_DOWN) {
                downX = event.x
                downY = event.y
            }
            false
        }
        tab.webView.setOnLongClickListener {
            tab.hitTest(downX, downY) { result ->
                val link = result.optString("url").takeIf { it.isNotBlank() }
                val image = result.optString("imageUrl").takeIf { it.isNotBlank() }
                val text = result.optString("text").takeIf { it.isNotBlank() }
                if (link != null || image != null) {
                    events.emit("page:link") {
                        put("tabId", tab.id)
                        put("url", nullableJson(link))
                        put("text", nullableJson(text))
                        put("imageUrl", nullableJson(image))
                    }
                }
            }
            // Let the WebView keep its own text-selection behaviour as well.
            false
        }
    }

    private fun installRendererClient(tab: BrowserTab) {
        WebViewCompat.setWebViewRenderProcessClient(
            tab.webView,
            object : WebViewRenderProcessClient() {
                override fun onRenderProcessUnresponsive(
                    view: WebView,
                    renderer: androidx.webkit.WebViewRenderProcess?,
                ) {
                    events.emit("tab:renderer") {
                        put("tabId", tab.id)
                        put("state", "unresponsive")
                    }
                }

                override fun onRenderProcessResponsive(
                    view: WebView,
                    renderer: androidx.webkit.WebViewRenderProcess?,
                ) {
                    events.emit("tab:renderer") {
                        put("tabId", tab.id)
                        put("state", "responsive")
                    }
                }
            },
        )
    }

    fun capturePreview(tabId: String, callback: (String?, Int, Int) -> Unit) {
        val tab = tabs[tabId]
        if (tab == null) {
            callback(null, 0, 0)
            return
        }
        tab.capturePreview(activity, callback)
    }

    fun describeTab(tabId: String): JSObject? = tabs[tabId]?.stateJson()
}
