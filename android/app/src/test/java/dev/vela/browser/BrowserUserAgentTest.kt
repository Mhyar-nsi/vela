package dev.vela.browser

import dev.vela.browser.browser.BrowserUserAgent
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BrowserUserAgentTest {

    private val androidUa =
        "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) " +
            "Version/4.0 Chrome/141.0.7390.122 Mobile Safari/537.36"

    private val webViewUa =
        "Mozilla/5.0 (Linux; Android 16; 23113RKC6G Build/BP2A.250605.031.A3; wv) " +
            "AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/158.0.8127.92 " +
            "Mobile Safari/537.36"

    @Test
    fun `desktop user agent keeps the webview chrome version`() {
        val desktop = BrowserUserAgent.desktopFrom(androidUa)
        assertTrue(desktop.contains("Chrome/141.0.7390.122"))
        assertTrue(desktop.contains("X11; Linux x86_64"))
        assertFalse(desktop.contains("Mobile"))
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
    fun `blank custom user agent keeps the device profile`() {
        val resolved = BrowserUserAgent.resolve(androidUa, "   ", desktop = false)
        assertEquals(BrowserUserAgent.compatibleMobile(androidUa), resolved)
        assertTrue(resolved.contains("Pixel 8"))
    }

    @Test
    fun `desktop mode without a custom agent switches to the desktop string`() {
        val resolved = BrowserUserAgent.resolve(androidUa, null, desktop = true)
        assertTrue(resolved.contains("X11"))
    }

    @Test
    fun `mobile user agent looks like chrome, not an embedded webview`() {
        val resolved = BrowserUserAgent.compatibleMobile(webViewUa)
        assertFalse(resolved.contains("; wv"))
        assertFalse(resolved.contains("Version/4.0"))
        assertTrue(resolved.contains("23113RKC6G"))
        assertTrue(resolved.contains("Chrome/158.0.8127.92"))
        assertTrue(resolved.contains("Mobile Safari/537.36"))
        assertTrue(resolved.endsWith("Mobile Safari/537.36"))
    }

    @Test
    fun `non webview agents are left untouched`() {
        val desktop = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 " +
            "Chrome/150.0.0.0 Safari/537.36"
        assertEquals(desktop, BrowserUserAgent.compatibleMobile(desktop))
    }

    @Test
    fun `wv marker before another token is removed`() {
        val agent = "Mozilla/5.0 (Linux; Android 14; Pixel 7; wv; Tablet) AppleWebKit/537.36 " +
            "Chrome/120.0.0.0 Safari/537.36"
        val resolved = BrowserUserAgent.compatibleMobile(agent)
        assertFalse(resolved.contains("wv"))
        assertTrue(resolved.contains("Tablet"))
        assertTrue(resolved.contains("Pixel 7"))
    }
}
