package dev.vela.browser

import android.content.Intent
import android.os.Bundle
import com.getcapacitor.BridgeActivity
import dev.vela.browser.browser.BrowserEnginePlugin

/**
 * Private session host. Runs in the `:private` OS process (see AndroidManifest), where
 * VelaApplication sets a separate WebView data directory before any WebView exists.
 *
 * The React app detects the process through `getBrowserInfo().isPrivate`, so it disables history
 * recording, session restore and tab persistence for this window.
 */
class PrivateMainActivity : BridgeActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(BrowserEnginePlugin::class.java)
        super.onCreate(savedInstanceState)
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        plugin()?.onRequestPermissionsResult(requestCode, permissions, grantResults)
    }

    @Deprecated("File chooser uses startActivityForResult for compatibility with the WebView callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        plugin()?.onActivityResult(requestCode, resultCode, data)
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        plugin()?.onTrimMemory(level)
    }

    override fun onDestroy() {
        plugin()?.onActivityDestroyed()
        super.onDestroy()
    }

    private fun plugin(): BrowserEnginePlugin? =
        bridge?.getPlugin("VelaBrowser")?.instance as? BrowserEnginePlugin
}
