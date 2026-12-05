package dev.vela.browser.browser

/**
 * User-agent policy.
 *
 * The desktop UA reuses the device's real Chrome/WebView version instead of a hard-coded one, so
 * sites receive a plausible, current browser rather than a frozen string. Pure functions, so the
 * behaviour is unit-tested without Android.
 */
object BrowserUserAgent {

    private val chromeVersion = Regex("Chrome/([0-9.]+)")

    fun chromeMajor(defaultUserAgent: String): String? =
        chromeVersion.find(defaultUserAgent)?.groupValues?.getOrNull(1)

    fun desktopFrom(defaultUserAgent: String): String {
        val version = chromeMajor(defaultUserAgent) ?: "140.0.0.0"
        return "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) " +
            "Chrome/$version Safari/537.36"
    }

    fun resolve(defaultUserAgent: String, custom: String?, desktop: Boolean): String {
        if (!custom.isNullOrBlank()) return custom
        return if (desktop) desktopFrom(defaultUserAgent) else defaultUserAgent
    }
}
