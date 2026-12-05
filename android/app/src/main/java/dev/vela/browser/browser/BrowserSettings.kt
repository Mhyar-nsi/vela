package dev.vela.browser.browser

import android.content.Context
import android.webkit.CookieManager
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.webkit.WebSettingsCompat

/**
 * Maps the validated preference model onto `WebSettings`.
 *
 * Security-relevant defaults are fixed here rather than being configurable from JavaScript:
 * file and content access are off, JavaScript-to-window automation is off, and mixed content is
 * blocked unless the user explicitly chose otherwise.
 */
object BrowserSettings {

    fun defaultUserAgent(context: Context): String = WebSettings.getDefaultUserAgent(context)

    fun desktopUserAgent(context: Context): String = BrowserUserAgent.desktopFrom(defaultUserAgent(context))

    fun resolveUserAgent(context: Context, settings: TabSettings): String =
        BrowserUserAgent.resolve(defaultUserAgent(context), settings.userAgent, settings.desktopMode)

    fun apply(context: Context, webView: WebView, settings: TabSettings) {
        val web = webView.settings
        web.javaScriptEnabled = settings.javaScriptEnabled
        web.domStorageEnabled = true
        web.databaseEnabled = true
        web.userAgentString = resolveUserAgent(context, settings)

        web.loadWithOverviewMode = true
        web.useWideViewPort = true
        web.setSupportZoom(true)
        web.builtInZoomControls = false
        web.displayZoomControls = false
        web.textZoom = settings.textZoom

        web.mixedContentMode = when (settings.mixedContentPolicy) {
            MixedContentPolicy.BLOCK -> WebSettings.MIXED_CONTENT_NEVER_ALLOW
            MixedContentPolicy.COMPATIBILITY -> WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            MixedContentPolicy.ALLOW -> WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
        }

        web.mediaPlaybackRequiresUserGesture = true
        web.javaScriptCanOpenWindowsAutomatically = false
        web.setSupportMultipleWindows(true)
        web.loadsImagesAutomatically = true
        web.blockNetworkImage = false
        web.cacheMode = WebSettings.LOAD_DEFAULT

        // A browser must never expose the app's private files to a page.
        web.allowFileAccess = false
        web.allowContentAccess = false
        web.allowFileAccessFromFileURLs = false
        web.allowUniversalAccessFromFileURLs = false

        web.saveFormData = settings.saveFormData
        web.setGeolocationEnabled(true)

        WebSettingsCompat.setSafeBrowsingEnabled(web, settings.safeBrowsingEnabled)

        val cookies = CookieManager.getInstance()
        cookies.setAcceptCookie(true)
        cookies.setAcceptThirdPartyCookies(webView, settings.thirdPartyCookiesEnabled)
    }

    /** User agent shown in the developer-tools information panel. */
    fun currentUserAgent(webView: WebView?): String = webView?.settings?.userAgentString ?: ""
}
