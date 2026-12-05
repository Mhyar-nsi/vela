package dev.vela.browser

import android.app.Application
import android.os.Build
import android.util.Log
import android.webkit.WebView
import dev.vela.browser.browser.ProcessUtils
import dev.vela.browser.browser.RemoteDebugging
import java.io.File

/**
 * Process-level WebView setup.
 *
 * The private session runs in `:private`, where the WebView data directory suffix is set once,
 * before any WebView exists. `setDataDirectorySuffix` is process-global, so this is the only
 * point in the app's life where it can happen — and the only way to give private browsing a
 * genuinely separate cookie jar, storage and HTTP cache on Android.
 */
class VelaApplication : Application() {

    override fun onCreate() {
        super.onCreate()

        if (ProcessUtils.isPrivateProcess(this)) {
            // Remove whatever the previous private session left on disk *before* WebView opens
            // its data directory. At this point no WebView has been created in this process.
            deleteRecursively(File(dataDir, "app_webview_private"))
            deleteRecursively(File(cacheDir, "WebView"))
            WebView.setDataDirectorySuffix("private")
            Log.i(TAG, "Private WebView profile initialised")
        }

        // Remote debugging (chrome://inspect) follows the stored setting. Debug builds default
        // to on; release builds default to off but can opt in from Settings.
        RemoteDebugging.apply(this)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            WebView.startSafeBrowsing(this) { initialized ->
                Log.i(TAG, "Safe Browsing initialised: $initialized")
            }
        }
    }

    private fun deleteRecursively(target: File) {
        if (!target.exists()) return
        runCatching { target.deleteRecursively() }
            .onFailure { Log.w(TAG, "Could not clear ${target.name}", it) }
    }

    companion object {
        private const val TAG = "VelaApplication"
    }
}
