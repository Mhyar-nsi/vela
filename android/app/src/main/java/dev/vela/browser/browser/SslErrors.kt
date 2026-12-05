package dev.vela.browser.browser

import android.net.http.SslError

/** Human-readable SSL failures. The browser never offers a way past these. */
object SslErrors {

    fun describe(primaryError: Int, host: String?): String {
        val reason = when (primaryError) {
            SslError.SSL_EXPIRED -> "The certificate has expired"
            SslError.SSL_IDMISMATCH -> "The certificate is issued for a different host"
            SslError.SSL_NOTYETVALID -> "The certificate is not valid yet"
            SslError.SSL_UNTRUSTED -> "The certificate is not trusted"
            else -> "The certificate could not be verified"
        }
        return if (host.isNullOrBlank()) reason else "$reason ($host)"
    }
}
