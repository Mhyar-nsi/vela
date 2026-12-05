package dev.vela.browser.browser

import android.content.Context
import android.content.pm.ApplicationInfo
import android.webkit.WebView

/**
 * Remote inspection through desktop Chrome (`chrome://inspect`).
 *
 * WebView debugging is off by default for release builds because any USB host that is allowed
 * to talk to the device could then read and modify page state. Vela is a developer browser, so
 * the switch is exposed in Settings and remembered across launches; debug builds start with it
 * enabled. The value has to be known before the first WebView exists, which is why it lives in
 * SharedPreferences and is read from `Application.onCreate`.
 */
object RemoteDebugging {

    private const val PREFS = "vela_debug"
    private const val KEY_ENABLED = "remote_debugging"

    fun isDebuggableBuild(context: Context): Boolean =
        (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0

    fun isEnabled(context: Context): Boolean =
        prefs(context).getBoolean(KEY_ENABLED, isDebuggableBuild(context))

    fun setEnabled(context: Context, enabled: Boolean): Boolean {
        prefs(context).edit().putBoolean(KEY_ENABLED, enabled).apply()
        WebView.setWebContentsDebuggingEnabled(enabled)
        return enabled
    }

    /** Applies the stored value to every WebView in the process. Call before creating one. */
    fun apply(context: Context) {
        WebView.setWebContentsDebuggingEnabled(isEnabled(context))
    }

    private fun prefs(context: Context) =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
}
