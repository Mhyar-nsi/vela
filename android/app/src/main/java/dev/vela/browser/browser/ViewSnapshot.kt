package dev.vela.browser.browser

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Rect
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.view.PixelCopy
import android.view.View
import java.io.ByteArrayOutputStream

/**
 * Captures what a WebView is actually showing.
 *
 * `WebView.draw(Canvas)` only replays the software display list, which is empty for the
 * hardware-accelerated compositor modern WebView uses — it produces a blank bitmap. PixelCopy
 * reads the real pixels from the window instead, so tab previews and the sheet backdrop match
 * the page. If PixelCopy is unavailable or refuses the region, the draw-based fallback still
 * yields something rather than failing the call.
 */
object ViewSnapshot {

    fun capture(
        activity: Activity,
        view: View,
        maxHeight: Int,
        callback: (String?, Int, Int) -> Unit,
    ) {
        val width = view.width
        val height = view.height
        if (width <= 0 || height <= 0 || !view.isAttachedToWindow) {
            callback(null, 0, 0)
            return
        }
        val location = IntArray(2)
        view.getLocationInWindow(location)
        val source = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val region = Rect(location[0], location[1], location[0] + width, location[1] + height)
        try {
            PixelCopy.request(
                activity.window,
                region,
                source,
                { result ->
                    if (result == PixelCopy.SUCCESS) {
                        deliver(source, maxHeight, callback)
                    } else {
                        source.recycle()
                        drawFallback(view, maxHeight, callback)
                    }
                },
                Handler(Looper.getMainLooper()),
            )
        } catch (_: Throwable) {
            source.recycle()
            drawFallback(view, maxHeight, callback)
        }
    }

    private fun drawFallback(view: View, maxHeight: Int, callback: (String?, Int, Int) -> Unit) {
        try {
            val source = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
            view.draw(Canvas(source))
            deliver(source, maxHeight, callback)
        } catch (_: Throwable) {
            callback(null, 0, 0)
        }
    }

    private fun deliver(source: Bitmap, maxHeight: Int, callback: (String?, Int, Int) -> Unit) {
        try {
            val scale = (maxHeight.toFloat() / source.height).coerceAtMost(1f)
            val target = if (scale < 1f) {
                Bitmap.createScaledBitmap(
                    source,
                    (source.width * scale).coerceAtLeast(1f).toInt(),
                    (source.height * scale).coerceAtLeast(1f).toInt(),
                    true,
                )
            } else {
                source
            }
            val stream = ByteArrayOutputStream()
            target.compress(Bitmap.CompressFormat.JPEG, 70, stream)
            val encoded = Base64.encodeToString(stream.toByteArray(), Base64.NO_WRAP)
            if (target !== source) source.recycle()
            callback("data:image/jpeg;base64,$encoded", target.width, target.height)
            target.recycle()
        } catch (_: Throwable) {
            callback(null, 0, 0)
        }
    }
}
