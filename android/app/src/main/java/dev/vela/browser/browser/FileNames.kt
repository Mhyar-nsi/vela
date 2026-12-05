package dev.vela.browser.browser

/**
 * Filename hygiene for downloads and saved pages.
 *
 * `URLUtil.guessFileName` honours Content-Disposition, which is attacker-controlled on a hostile
 * page. Path separators and Windows-reserved characters are replaced so the name can only ever
 * be a single file inside the app's download directory.
 */
object FileNames {

    private val illegal = Regex("[\\\\/:*?\"<>|\\u0000-\\u001F]")

    fun sanitise(name: String, fallback: String, maxLength: Int = 120): String {
        val cleaned = illegal.replace(name, "_").trim().trimEnd('.')
        if (cleaned.isEmpty()) return fallback
        return cleaned.take(maxLength)
    }
}
