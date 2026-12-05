package dev.vela.browser.browser

import android.net.Uri
import android.os.Message
import android.view.View
import android.webkit.ConsoleMessage
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView

/**
 * Page-level callbacks: console, progress, file uploads, permissions, popups and fullscreen
 * video. Each callback forwards to a focused collaborator instead of doing work inline.
 */
class BrowserChromeClient(
    private val tab: BrowserTab,
    private val session: BrowserSession,
    private val events: BrowserEventManager,
    private val permissions: BrowserPermissionManager,
    private val fileChooser: BrowserFileChooser,
    private val consoleEnabled: () -> Boolean,
) : WebChromeClient() {

    override fun onProgressChanged(view: WebView, newProgress: Int) {
        tab.progress = newProgress
        tab.loading = newProgress < 100
        events.emit("tab:state") {
            put("tabId", tab.id)
            put(
                "patch",
                com.getcapacitor.JSObject().apply {
                    put("progress", newProgress)
                    put("loading", newProgress < 100)
                },
            )
        }
    }

    override fun onReceivedTitle(view: WebView, title: String?) {
        tab.title = title.orEmpty()
        events.emit("tab:state") {
            put("tabId", tab.id)
            put("patch", com.getcapacitor.JSObject().apply { put("title", tab.title) })
        }
    }

    override fun onReceivedIcon(view: WebView?, icon: android.graphics.Bitmap?) {
        if (icon == null) return
        val stream = java.io.ByteArrayOutputStream()
        icon.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, stream)
        val encoded = android.util.Base64.encodeToString(stream.toByteArray(), android.util.Base64.NO_WRAP)
        tab.faviconUrl = "data:image/png;base64,$encoded"
        events.emit("tab:state") {
            put("tabId", tab.id)
            put("patch", com.getcapacitor.JSObject().apply { put("faviconUrl", tab.faviconUrl) })
        }
    }

    override fun onConsoleMessage(message: ConsoleMessage): Boolean {
        if (!consoleEnabled()) return true
        events.emit("console") {
            put("tabId", tab.id)
            put("level", mapLevel(message.messageLevel()))
            put("message", message.message() ?: "")
            put("timestamp", System.currentTimeMillis())
            put("sourceUrl", nullableJson(message.sourceId()))
            put("line", message.lineNumber())
        }
        return true
    }

    override fun onShowFileChooser(
        webView: WebView?,
        filePathCallback: ValueCallback<Array<Uri>>?,
        fileChooserParams: WebChromeClient.FileChooserParams?,
    ): Boolean {
        if (filePathCallback == null) return false
        return fileChooser.show(tab, filePathCallback, fileChooserParams)
    }

    override fun onPermissionRequest(request: PermissionRequest) {
        permissions.requestWebPermission(tab, request)
    }

    override fun onPermissionRequestCanceled(request: PermissionRequest) {
        permissions.cancelWebPermission(request)
    }

    override fun onGeolocationPermissionsShowPrompt(
        origin: String?,
        callback: GeolocationPermissions.Callback?,
    ) {
        if (origin == null || callback == null) return
        permissions.requestGeolocation(tab, origin, callback)
    }

    override fun onCreateWindow(
        view: WebView?,
        isDialog: Boolean,
        isUserGesture: Boolean,
        resultMsg: Message?,
    ): Boolean {
        if (resultMsg == null) return false
        return session.createPopupTab(tab, isUserGesture, resultMsg)
    }

    override fun onCloseWindow(window: WebView?) {
        if (window == null) return
        session.closeByWebView(window)
    }

    override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
        if (view == null || callback == null) return
        session.enterFullscreen(tab, view, callback)
    }

    override fun onHideCustomView() {
        session.exitFullscreen()
    }

    private fun mapLevel(level: ConsoleMessage.MessageLevel?): String = when (level) {
        ConsoleMessage.MessageLevel.TIP -> "info"
        ConsoleMessage.MessageLevel.LOG -> "log"
        ConsoleMessage.MessageLevel.WARNING -> "warning"
        ConsoleMessage.MessageLevel.ERROR -> "error"
        ConsoleMessage.MessageLevel.DEBUG -> "debug"
        else -> "log"
    }
}
