package dev.vela.browser

import android.content.Intent
import android.os.Bundle
import android.view.View
import com.getcapacitor.BridgeActivity
import dev.vela.browser.browser.BrowserEnginePlugin

/**
 * Hosts the React interface and the native WebView overlay.
 *
 * The activity forwards exactly four things to the plugin: permission results, file-picker
 * results, external VIEW intents and memory-pressure callbacks. Everything else is driven by
 * the React layer through Capacitor.
 */
class MainActivity : BridgeActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(BrowserEnginePlugin::class.java)
        super.onCreate(savedInstanceState)
        // The browser UI is a scrolling document too; Android's overscroll stretch glow on it
        // read as a stray light band at the top of the developer tools.
        bridge?.webView?.overScrollMode = View.OVER_SCROLL_NEVER
        plugin()?.handleIncomingIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        plugin()?.handleIncomingIntent(intent)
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
