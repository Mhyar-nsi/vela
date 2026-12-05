package dev.vela.browser

import dev.vela.browser.browser.BrowserUserAgent
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class BrowserUserAgentTest {

    private val androidUa =
        "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) " +
            "Version/4.0 Chrome/141.0.7390.122 Mobile Safari/537.36"

    @Test
    fun `desktop user agent keeps the webview chrome version`() {
        val desktop = BrowserUserAgent.desktopFrom(androidUa)
        assertTrue(desktop.contains("Chrome/141.0.7390.122"))
        assertTrue(desktop.contains("X11; Linux x86_64"))
        assertTrue(!desktop.contains("Mobile"))
    }

    @Test
    fun `desktop user agent falls back when the version is missing`() {
        val desktop = BrowserUserAgent.desktopFrom("SomeAgent/1.0")
        assertTrue(desktop.contains("Chrome/"))
    }

    @Test
    fun `custom user agent wins over desktop mode`() {
        val resolved = BrowserUserAgent.resolve(androidUa, "MyAgent/2.0", desktop = true)
        assertEquals("MyAgent/2.0", resolved)
    }

    @Test
    fun `blank custom user agent keeps the platform default`() {
        val resolved = BrowserUserAgent.resolve(androidUa, "   ", desktop = false)
        assertEquals(androidUa, resolved)
    }

    @Test
    fun `desktop mode without a custom agent switches to the desktop string`() {
        val resolved = BrowserUserAgent.resolve(androidUa, null, desktop = true)
        assertTrue(resolved.contains("X11"))
    }
}
