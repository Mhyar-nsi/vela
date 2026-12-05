package dev.vela.browser.browser

import android.content.Intent
import android.content.pm.ApplicationInfo
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.webkit.CookieManager
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewDatabase
import androidx.appcompat.app.AppCompatActivity
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import dev.vela.browser.PrivateMainActivity
import java.net.HttpURLConnection
import java.net.URL

/**
 * The only path from React into the native browser engine.
 *
 * Every argument is parsed into a typed model before use. The plugin never exposes a
 * JavaScript interface to pages: commands arrive over Capacitor's trusted bridge from the app's
 * own bundle, and pages can only reach the engine through the WebView APIs Android provides
 * (navigation, console output and permission prompts).
 */
@CapacitorPlugin(name = "VelaBrowser")
class BrowserEnginePlugin : Plugin() {

    private lateinit var events: BrowserEventManager
    private lateinit var viewHost: BrowserViewHost
    private lateinit var downloads: BrowserDownloadManager
    private lateinit var networkCapture: NetworkCaptureController
    private lateinit var permissions: BrowserPermissionManager
    private lateinit var fileChooser: BrowserFileChooser
    private lateinit var broker: RuntimePermissionBroker
    private lateinit var session: BrowserSession

    private var consoleCaptureEnabled = true
    private var pendingLaunchUrl: String? = null
    private var launchUrlConsumed = false

    override fun load() {
        val activity = bridge.activity as? AppCompatActivity
            ?: throw IllegalStateException("VelaBrowser requires an AppCompatActivity host")
        val isPrivate = ProcessUtils.isPrivateProcess(activity)

        events = BrowserEventManager { payload ->
            notifyListeners(BrowserEventManager.EVENT_NAME, payload)
        }
        broker = RuntimePermissionBroker(activity)
        viewHost = BrowserViewHost(activity)
        networkCapture = NetworkCaptureController(events)
        downloads = BrowserDownloadManager(activity, events).also { it.register() }
        permissions = BrowserPermissionManager(broker, events)
        fileChooser = BrowserFileChooser(activity, broker)
        session = BrowserSession(
            activity = activity,
            events = events,
            viewHost = viewHost,
            downloads = downloads,
            permissions = permissions,
            fileChooser = fileChooser,
            networkCapture = networkCapture,
            isPrivate = isPrivate,
            consoleEnabled = { consoleCaptureEnabled },
        )

        readLaunchIntent(activity.intent, isPrivate)
    }

    /* ------------------------------------------------------------------ */
    /* Tabs                                                                */
    /* ------------------------------------------------------------------ */

    @PluginMethod
    fun createTab(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::createTab)) return
        val tabId = call.getString("tabId") ?: return call.reject("tabId is required")
        val url = call.getString("url") ?: ""
        val settingsJson = call.getObject("settings") ?: return call.reject("settings are required")
        val settings = TabSettings.fromJson(settingsJson)
        val activate = call.getBoolean("activate") ?: true
        session.createTab(tabId, url, settings, activate)
        call.resolve()
    }

    @PluginMethod
    fun activateTab(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::activateTab)) return
        val tabId = call.getString("tabId") ?: return call.reject("tabId is required")
        if (session.find(tabId) == null) return call.reject("No such tab")
        session.activate(tabId)
        call.resolve()
    }

    @PluginMethod
    fun closeTab(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::closeTab)) return
        val tabId = call.getString("tabId") ?: return call.reject("tabId is required")
        session.close(tabId)
        call.resolve()
    }

    @PluginMethod
    fun closeAllTabs(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::closeAllTabs)) return
        session.closeAll()
        call.resolve()
    }

    @PluginMethod
    fun suspendTab(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::suspendTab)) return
        val tabId = call.getString("tabId") ?: return call.reject("tabId is required")
        session.suspend(tabId)
        call.resolve()
    }

    @PluginMethod
    fun navigate(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::navigate)) return
        val tabId = call.getString("tabId") ?: return call.reject("tabId is required")
        val url = call.getString("url") ?: return call.reject("url is required")
        if (session.find(tabId) == null) return call.reject("No such tab")
        session.navigate(tabId, url)
        call.resolve()
    }

    @PluginMethod
    fun goBack(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::goBack)) return
        session.goBack(call.getString("tabId") ?: return call.reject("tabId is required"))
        call.resolve()
    }

    @PluginMethod
    fun goForward(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::goForward)) return
        session.goForward(call.getString("tabId") ?: return call.reject("tabId is required"))
        call.resolve()
    }

    @PluginMethod
    fun reload(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::reload)) return
        session.reload(call.getString("tabId") ?: return call.reject("tabId is required"))
        call.resolve()
    }

    @PluginMethod
    fun stopLoading(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::stopLoading)) return
        session.stopLoading(call.getString("tabId") ?: return call.reject("tabId is required"))
        call.resolve()
    }

    @PluginMethod
    fun updateTabSettings(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::updateTabSettings)) return
        val tabId = call.getString("tabId") ?: return call.reject("tabId is required")
        val settingsJson = call.getObject("settings") ?: return call.reject("settings are required")
        session.updateSettings(tabId, TabSettings.fromJson(settingsJson))
        call.resolve()
    }

    @PluginMethod
    fun setViewport(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::setViewport)) return
        val visible = call.getBoolean("visible") ?: false
        val rect = ViewRect(
            x = call.getInt("x") ?: 0,
            y = call.getInt("y") ?: 0,
            width = call.getInt("width") ?: 0,
            height = call.getInt("height") ?: 0,
        )
        session.setViewport(visible, rect)
        call.resolve()
    }

    /* ------------------------------------------------------------------ */
    /* Page inspection                                                     */
    /* ------------------------------------------------------------------ */

    @PluginMethod
    fun getPageSource(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::getPageSource)) return
        val tabId = call.getString("tabId") ?: return call.reject("tabId is required")
        val mode = call.getString("mode") ?: "dom"
        val tab = session.find(tabId) ?: return call.reject("No such tab")

        if (mode != "original") {
            tab.captureRenderedDom { html ->
                call.resolve(sourceResult(html, "dom"))
            }
            return
        }

        // "Original" is a fresh GET with the tab's cookies and user agent. It is not the exact
        // byte stream the WebView rendered (it may have been a POST, or the site may vary), which
        // the UI states explicitly. Done off the main thread.
        Thread {
            try {
                val html = fetchOriginal(tab)
                activity().runOnUiThread {
                    call.resolve(sourceResult(html, "original"))
                }
            } catch (error: Exception) {
                activity().runOnUiThread {
                    call.reject(error.message ?: "Could not fetch the page source")
                }
            }
        }.start()
    }

    @PluginMethod
    fun evaluateJavaScript(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::evaluateJavaScript)) return
        val tabId = call.getString("tabId") ?: return call.reject("tabId is required")
        val code = call.getString("code") ?: return call.reject("code is required")
        val tab = session.find(tabId) ?: return call.reject("No such tab")
        tab.evaluate(code) { value, error ->
            call.resolve(
                JSObject().apply {
                    put("value", value ?: "")
                    put("exception", nullableJson(error))
                },
            )
        }
    }

    @PluginMethod
    fun capturePreview(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::capturePreview)) return
        val tabId = call.getString("tabId") ?: return call.reject("tabId is required")
        if (session.find(tabId) == null) return call.reject("No such tab")
        session.capturePreview(tabId) { dataUrl, width, height ->
            call.resolve(
                JSObject().apply {
                    put("dataUrl", nullableJson(dataUrl))
                    put("width", width)
                    put("height", height)
                },
            )
        }
    }

    /**
     * Captures the visible page at native resolution. The colour picker and the element
     * inspector sample this bitmap, so a JPEG preview (which shifts colours) is not enough.
     */
    @PluginMethod
    fun captureScreenshot(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::captureScreenshot)) return
        val tabId = call.getString("tabId") ?: return call.reject("tabId is required")
        val tab = session.find(tabId) ?: return call.reject("No such tab")
        ViewSnapshot.captureFullResolution(activity(), tab.webView) { dataUrl, width, height ->
            call.resolve(
                JSObject().apply {
                    put("dataUrl", nullableJson(dataUrl))
                    put("width", width)
                    put("height", height)
                },
            )
        }
    }

    @PluginMethod
    fun exitFullscreen(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::exitFullscreen)) return
        session.exitFullscreen()
        call.resolve()
    }

    @PluginMethod
    fun setRemoteDebugging(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::setRemoteDebugging)) return
        val enabled = call.getBoolean("enabled") ?: false
        RemoteDebugging.setEnabled(activity(), enabled)
        call.resolve(JSObject().apply { put("enabled", enabled) })
    }

    @PluginMethod
    fun getRemoteDebugging(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::getRemoteDebugging)) return
        call.resolve(
            JSObject().apply {
                put("enabled", RemoteDebugging.isEnabled(activity()))
                put("debuggable", RemoteDebugging.isDebuggableBuild(activity()))
            },
        )
    }

    @PluginMethod
    fun getBrowserInfo(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::getBrowserInfo)) return
        val activity = activity()
        val tab = session.activeTab()
        val metrics = activity.resources.displayMetrics
        val insets = viewHost.systemBarInsets()
        val webViewPackage = WebView.getCurrentWebViewPackage()
        val info = JSObject().apply {
            put("url", tab?.url ?: "")
            put("title", tab?.title ?: "")
            put(
                "userAgent",
                BrowserSettings.currentUserAgent(tab?.webView).takeIf { it.isNotBlank() }
                    ?: BrowserSettings.defaultUserAgent(context),
            )
            put("screenWidth", metrics.widthPixels)
            put("screenHeight", metrics.heightPixels)
            put("screenDensity", metrics.density.toDouble())
            val fallbackWidth = (metrics.widthPixels / metrics.density).toInt()
            val fallbackHeight = (metrics.heightPixels / metrics.density).toInt()
            put("viewportWidth", viewHost.viewportCssWidth().takeIf { it > 0 } ?: fallbackWidth)
            put("viewportHeight", viewHost.viewportCssHeight().takeIf { it > 0 } ?: fallbackHeight)
            put("devicePixelRatio", metrics.density.toDouble())
            put(
                "webViewVersion",
                if (webViewPackage != null) "WebView ${webViewPackage.versionName}" else "WebView (unknown)",
            )
            put("javaScriptEnabled", tab?.settings?.javaScriptEnabled ?: true)
            put("secure", tab?.isSecure() ?: false)
            put("isPrivate", session.isPrivate)
            put("processName", ProcessUtils.currentProcessName(activity))
            put("androidSdk", Build.VERSION.SDK_INT)
            put("remoteDebugging", RemoteDebugging.isEnabled(activity))
            put("fullscreen", session.isFullscreen())
            put(
                "insets",
                JSObject().apply {
                    put("top", insets[1])
                    put("bottom", insets[3])
                    put("left", insets[0])
                    put("right", insets[2])
                    put("keyboard", viewHost.imeHeight())
                },
            )
        }
        call.resolve(info)
    }

    /* ------------------------------------------------------------------ */
    /* Data management                                                     */
    /* ------------------------------------------------------------------ */

    @PluginMethod
    fun clearBrowsingData(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::clearBrowsingData)) return
        val cookies = call.getBoolean("cookies") ?: false
        val cache = call.getBoolean("cache") ?: false
        val webStorage = call.getBoolean("webStorage") ?: false
        val formData = call.getBoolean("formData") ?: false

        if (cookies) {
            CookieManager.getInstance().removeAllCookies(null)
            CookieManager.getInstance().flush()
        }
        if (cache) session.clearCacheAll()
        if (webStorage) WebStorage.getInstance().deleteAllData()
        if (formData) {
            WebViewDatabase.getInstance(context).clearFormData()
            WebViewDatabase.getInstance(context).clearHttpAuthUsernamePassword()
        }
        call.resolve()
    }

    @PluginMethod
    fun getStorageInfo(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::getStorageInfo)) return
        val origin = call.getString("origin") ?: return call.reject("origin is required")
        val storage = WebStorage.getInstance()
        val result = JSObject().apply { put("origin", origin) }
        var pending = 2
        val finish = {
            pending -= 1
            if (pending == 0) call.resolve(result)
        }
        storage.getUsageForOrigin(origin) { usage ->
            result.put("usage", usage ?: 0L)
            finish()
        }
        storage.getQuotaForOrigin(origin) { quota ->
            result.put("quota", quota ?: 0L)
            finish()
        }
    }

    @PluginMethod
    fun clearSiteData(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::clearSiteData)) return
        val origin = call.getString("origin") ?: return call.reject("origin is required")
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            return call.reject("Per-site storage clearing needs Android 10 or newer")
        }
        runCatching { WebStorage.getInstance().deleteOrigin(origin) }
            .onSuccess { call.resolve() }
            .onFailure { call.reject(it.message ?: "Could not clear site storage") }
    }

    @PluginMethod
    fun savePageSource(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::savePageSource)) return
        val fileName = call.getString("fileName") ?: return call.reject("fileName is required")
        val content = call.getString("content") ?: return call.reject("content is required")
        Thread {
            try {
                val saved = FileExporter.save(context, fileName, content)
                activity().runOnUiThread {
                    call.resolve(JSObject().apply { put("uri", saved.label) })
                }
            } catch (error: Exception) {
                activity().runOnUiThread {
                    call.reject(error.message ?: "Could not save the file")
                }
            }
        }.start()
    }

    /* ------------------------------------------------------------------ */
    /* Downloads                                                           */
    /* ------------------------------------------------------------------ */

    @PluginMethod
    fun listDownloads(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::listDownloads)) return
        call.resolve(JSObject().apply { put("items", downloads.list()) })
    }

    @PluginMethod
    fun downloadAction(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::downloadAction)) return
        val action = call.getString("action") ?: return call.reject("action is required")
        val id = call.getString("id") ?: return call.reject("id is required")
        when (action) {
            "pause" -> downloads.pause(id)
            "resume" -> downloads.resume(id)
            "cancel" -> downloads.cancel(id)
            "remove" -> downloads.remove(id)
            "open" -> if (!downloads.open(id)) {
                return call.reject("No app can open this file on this device")
            }
            "share" -> if (!downloads.share(id)) {
                return call.reject("Could not share this file")
            }
            else -> return call.reject("Unknown download action: $action")
        }
        call.resolve()
    }

    @PluginMethod
    fun retryDownload(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::retryDownload)) return
        val url = call.getString("url") ?: return call.reject("url is required")
        val record = downloads.retry(
            url = url,
            fileName = call.getString("fileName"),
            mimeType = call.getString("mimeType"),
            userAgent = call.getString("userAgent"),
        )
        call.resolve(record)
    }

    /* ------------------------------------------------------------------ */
    /* Permissions, intents and sessions                                   */
    /* ------------------------------------------------------------------ */

    @PluginMethod
    fun respondPermission(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::respondPermission)) return
        val requestId = call.getString("requestId") ?: return call.reject("requestId is required")
        val allow = call.getBoolean("allow") ?: false
        val remember = call.getBoolean("remember") ?: false
        permissions.respond(requestId, allow, remember)
        call.resolve()
    }

    @PluginMethod
    fun openExternal(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::openExternal)) return
        val url = call.getString("url") ?: return call.reject("url is required")
        session.openExternal(android.net.Uri.parse(url))
        call.resolve()
    }

    @PluginMethod
    fun share(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::share)) return
        val url = call.getString("url") ?: ""
        val title = call.getString("title") ?: url
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, title)
            putExtra(Intent.EXTRA_TEXT, url)
        }
        runCatching {
            activity().startActivity(Intent.createChooser(intent, title.ifBlank { "Share" }))
        }.onFailure {
            return call.reject("Could not open the share sheet")
        }
        call.resolve()
    }

    @PluginMethod
    fun setSafeBrowsing(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::setSafeBrowsing)) return
        session.setSafeBrowsing(call.getBoolean("enabled") ?: true)
        call.resolve()
    }

    @PluginMethod
    fun setNetworkCapture(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::setNetworkCapture)) return
        networkCapture.enabled = call.getBoolean("enabled") ?: false
        call.resolve()
    }

    @PluginMethod
    fun setConsoleCapture(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::setConsoleCapture)) return
        consoleCaptureEnabled = call.getBoolean("enabled") ?: true
        call.resolve()
    }

    @PluginMethod
    fun consumeLaunchUrl(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::consumeLaunchUrl)) return
        val url = pendingLaunchUrl
        pendingLaunchUrl = null
        launchUrlConsumed = true
        call.resolve(JSObject().apply { put("url", nullableJson(url)) })
    }

    @PluginMethod
    fun startPrivateSession(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::startPrivateSession)) return
        if (session.isPrivate) return call.reject("Already in a private session")
        val intent = Intent(context, PrivateMainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_MULTIPLE_TASK)
        }
        activity().startActivity(intent)
        call.resolve()
    }

    @PluginMethod
    fun endPrivateSession(call: PluginCall) {
        if (rerunOnMainIfNeeded(call, ::endPrivateSession)) return
        if (!session.isPrivate) return call.reject("Not in a private session")
        erasePrivateProfile()
        call.resolve()
    }

    /* ------------------------------------------------------------------ */
    /* Host callbacks                                                      */
    /* ------------------------------------------------------------------ */

    fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ): Boolean = broker.onRequestPermissionsResult(requestCode, permissions, grantResults)

    fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?): Boolean =
        fileChooser.onActivityResult(requestCode, resultCode, data)

    fun onTrimMemory(level: Int) {
        session.trimMemory(level)
    }

    fun onActivityDestroyed() {
        downloads.unregister()
        fileChooser.cancel()
        session.destroyAll()
    }

    /** Called by the activity for ACTION_VIEW intents and for in-app link handoffs. */
    fun setLaunchUrl(url: String?) {
        if (url.isNullOrBlank()) return
        if (!url.startsWith("http://") && !url.startsWith("https://")) return
        if (session.tabCount() > 0) {
            events.emit("external:url") { put("url", url) }
        } else {
            pendingLaunchUrl = url
        }
    }

    fun handleIncomingIntent(intent: Intent?) {
        if (intent?.action != Intent.ACTION_VIEW) return
        setLaunchUrl(intent.dataString)
    }

    /* ------------------------------------------------------------------ */
    /* Internals                                                           */
    /* ------------------------------------------------------------------ */

    private fun readLaunchIntent(intent: Intent?, isPrivate: Boolean) {
        if (isPrivate) return
        if (intent?.action == Intent.ACTION_VIEW) {
            pendingLaunchUrl = intent.dataString?.takeIf {
                it.startsWith("http://") || it.startsWith("https://")
            }
        }
    }

    private fun erasePrivateProfile() {
        runCatching {
            WebStorage.getInstance().deleteAllData()
            CookieManager.getInstance().removeAllCookies(null)
            CookieManager.getInstance().flush()
            WebViewDatabase.getInstance(context).clearFormData()
            WebViewDatabase.getInstance(context).clearHttpAuthUsernamePassword()
            session.clearCacheAll()
        }
        session.closeAll()
        val host = activity()
        host.finishAndRemoveTask()
        // The process owns the private WebView profile; ending it removes the remaining
        // renderer state and open file handles. Data was already erased above.
        Handler(Looper.getMainLooper()).postDelayed(
            { Process.killProcess(Process.myPid()) },
            350,
        )
    }

    private fun fetchOriginal(tab: BrowserTab): String {
        val url = tab.url.ifBlank { return "" }
        val connection = (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 15_000
            readTimeout = 20_000
            instanceFollowRedirects = true
            requestMethod = "GET"
            setRequestProperty("User-Agent", BrowserSettings.currentUserAgent(tab.webView))
            setRequestProperty("Accept", "text/html,application/xhtml+xml,*/*;q=0.8")
            tab.cookieHeader().takeIf { it.isNotBlank() }?.let { setRequestProperty("Cookie", it) }
        }
        try {
            val stream = if (connection.responseCode in 200..299) connection.inputStream else connection.errorStream
                ?: throw IllegalStateException("HTTP ${connection.responseCode}")
            return stream.bufferedReader(Charsets.UTF_8).use { reader ->
                val builder = StringBuilder()
                val buffer = CharArray(16 * 1024)
                var total = 0
                while (true) {
                    val read = reader.read(buffer)
                    if (read <= 0) break
                    total += read
                    if (total > 5 * 1024 * 1024) break
                    builder.append(buffer, 0, read)
                }
                builder.toString()
            }
        } finally {
            connection.disconnect()
        }
    }

    private fun sourceResult(html: String, mode: String): JSObject = JSObject().apply {
        put("html", html)
        put("mode", mode)
        put("capturedAt", System.currentTimeMillis())
        put("byteLength", html.toByteArray(Charsets.UTF_8).size)
    }

    private fun activity(): AppCompatActivity = bridge.activity as AppCompatActivity

    /**
     * Capacitor dispatches plugin calls on its own bridge thread, but every `WebView` operation
     * (construction included) must run on the UI thread. Methods that touch the engine re-post
     * themselves here and return; the re-posted call then runs normally.
     */
    private fun rerunOnMainIfNeeded(call: PluginCall, retry: (PluginCall) -> Unit): Boolean {
        if (Looper.myLooper() == Looper.getMainLooper()) return false
        activity().runOnUiThread { retry(call) }
        return true
    }

    @Suppress("unused")
    private fun debugFlag(): Boolean =
        (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0

    @Suppress("unused")
    private fun emptyArray(): JSArray = JSArray()

    @Suppress("unused")
    private fun launchConsumed(): Boolean = launchUrlConsumed
}
