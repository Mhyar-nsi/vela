package dev.vela.browser.browser

/**
 * User-agent policy.
 *
 * Android WebView reports itself with the `; wv` marker and `Version/4.0`, which many sites
 * treat as an in-app embedder rather than a browser: they serve degraded layouts, and a few
 * Google properties answer 403. The mobile profile therefore keeps the device's real model,
 * Android version and Chrome version but presents exactly like Chrome for Android. Desktop mode
 * derives a desktop Chrome string from the same engine version. Pure functions, so the
 * behaviour is unit-tested without Android.
 */
object BrowserUserAgent {

    private val chromeVersion = Regex("Chrome/([0-9.]+)")
    private val androidSegment = Regex("\\(([^)]*)\\)")
    private val versionToken = Regex("\\s*Version/[0-9.]+\\s*")
    private val repeatedWhitespace = Regex("\\s{2,}")

    fun chromeMajor(defaultUserAgent: String): String? =
        chromeVersion.find(defaultUserAgent)?.groupValues?.getOrNull(1)

    fun desktopFrom(defaultUserAgent: String): String {
        val version = chromeVersion.find(defaultUserAgent)?.groupValues?.getOrNull(1) ?: "140.0.0.0"
        return "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) " +
            "Chrome/$version Safari/537.36"
    }

    /**
     * Strips the WebView-only markers while keeping the real device and engine information:
     * `; wv` out of the platform segment and the legacy `Version/4.0` token out of the string.
     * Anything that is not a recognisable Android WebView agent is returned unchanged.
     */
    fun compatibleMobile(defaultUserAgent: String): String {
        if (!defaultUserAgent.contains("Android") || !defaultUserAgent.contains("Chrome/")) {
            return defaultUserAgent
        }
        val platform = androidSegment.find(defaultUserAgent)
        var result = defaultUserAgent
        if (platform != null) {
            val cleaned = platform.groupValues[1]
                .replace(Regex(";\\s*wv\\s*$"), "")
                .replace(Regex(";\\s*wv\\s*;"), ";")
                .trim()
            result = result.replace(platform.value, "($cleaned)")
        }
        result = result.replace(versionToken, " ")
        result = result.replace(repeatedWhitespace, " ").trim()
        return result
    }

    fun resolve(defaultUserAgent: String, custom: String?, desktop: Boolean): String {
        if (!custom.isNullOrBlank()) return custom
        return if (desktop) desktopFrom(defaultUserAgent) else compatibleMobile(defaultUserAgent)
    }
}
