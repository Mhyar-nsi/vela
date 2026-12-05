package dev.vela.browser.browser

import android.os.Handler
import android.os.Looper
import com.getcapacitor.JSObject

/**
 * Single outbound channel to React.
 *
 * All events share one name (`velaNativeEvent`) and a `type` discriminator, matching the
 * `NativeEventSchema` discriminated union. Events produced on WebView background threads
 * (network interception, download polling) are marshalled to the main thread before they touch
 * the WebView's JavaScript bridge.
 */
class BrowserEventManager(private val sender: (JSObject) -> Unit) {

    private val main = Handler(Looper.getMainLooper())

    fun emit(type: String, build: JSObject.() -> Unit = {}) {
        val payload = JSObject()
        payload.put("type", type)
        payload.build()
        if (Looper.myLooper() == Looper.getMainLooper()) {
            sender(payload)
        } else {
            main.post { sender(payload) }
        }
    }

    companion object {
        const val EVENT_NAME = "velaNativeEvent"
    }
}
