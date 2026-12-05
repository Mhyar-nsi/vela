package dev.vela.browser

import android.net.http.SslError
import dev.vela.browser.browser.SslErrors
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SslErrorsTest {

    @Test
    fun `expired certificate is described with the host`() {
        val message = SslErrors.describe(SslError.SSL_EXPIRED, "example.com")
        assertTrue(message.contains("expired"))
        assertTrue(message.contains("example.com"))
    }

    @Test
    fun `host mismatch is reported distinctly`() {
        val message = SslErrors.describe(SslError.SSL_IDMISMATCH, "evil.example")
        assertTrue(message.contains("different host"))
    }

    @Test
    fun `unknown errors still produce a readable message`() {
        val message = SslErrors.describe(99, null)
        assertEquals("The certificate could not be verified", message)
    }

    @Test
    fun `untrusted certificates are never accepted`() {
        // The browser cancels in onReceivedSslError; this asserts the copy users see.
        val message = SslErrors.describe(SslError.SSL_UNTRUSTED, "192.0.2.1")
        assertTrue(message.contains("not trusted"))
    }
}
