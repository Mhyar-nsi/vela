package dev.vela.browser.browser

import android.graphics.Color
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.getcapacitor.BridgeActivity

/**
 * Hosts the browser WebViews in a transparent overlay above the Capacitor WebView.
 *
 * The React layout reports the rectangle it reserved for page content, in CSS pixels. This host
 * converts that rectangle to device pixels with the display density, then offsets it by the
 * difference between the Capacitor WebView's screen position and the overlay's own. That makes
 * the geometry correct whether the activity is edge-to-edge, inset by the status bar, resized by
 * the keyboard, or rotated — without the UI having to know about insets at all.
 */
class BrowserViewHost(private val activity: AppCompatActivity) {

    private val overlay = FrameLayout(activity).apply {
        layoutParams = ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT,
        )
        setBackgroundColor(Color.TRANSPARENT)
        visibility = View.GONE
        clipChildren = true
    }

    private var visible = false
    private var rect = ViewRect(0, 0, 0, 0)

    init {
        val content = activity.findViewById<ViewGroup>(android.R.id.content)
        content.addView(overlay)
        ViewCompat.setOnApplyWindowInsetsListener(overlay) { _, insets ->
            applyLayout()
            insets
        }
    }

    fun attach(webView: WebView) {
        // Exactly one page view may live in the overlay. Leaving suspended tabs attached put an
        // unpositioned MATCH_PARENT sibling above the chrome, which is why some sites opened
        // full-screen over the address bar and the tab bar.
        for (index in overlay.childCount - 1 downTo 0) {
            val child = overlay.getChildAt(index)
            if (child !== webView) overlay.removeViewAt(index)
        }
        if (webView.parent !== overlay) {
            (webView.parent as? ViewGroup)?.removeView(webView)
            overlay.addView(
                webView,
                FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT,
                ),
            )
        }
        applyLayout()
    }

    fun detach(webView: WebView) {
        if (webView.parent === overlay) overlay.removeView(webView)
    }

    fun setViewport(nextVisible: Boolean, nextRect: ViewRect) {
        visible = nextVisible
        rect = nextRect
        applyLayout()
    }

    fun isShowing(): Boolean = visible && !rect.isEmpty

    /** Last rectangle React asked for, restored after a fullscreen page exits. */
    fun currentRect(): ViewRect = rect

    private fun applyLayout() {
        if (overlay.childCount == 0 || !visible || rect.isEmpty) {
            overlay.visibility = View.GONE
            return
        }

        // Children start life at MATCH_PARENT. Showing the overlay before their real bounds are
        // laid out painted a full-screen white WebView for a frame on some sites, so they are
        // measured first and only then revealed (INVISIBLE still takes part in layout).
        val density = activity.resources.displayMetrics.density
        val hostWidth = if (overlay.width > 0) overlay.width else activity.resources.displayMetrics.widthPixels
        val hostHeight = if (overlay.height > 0) overlay.height else activity.resources.displayMetrics.heightPixels
        val width = (rect.width * density).toInt().coerceIn(1, hostWidth)
        val height = (rect.height * density).toInt().coerceIn(1, hostHeight)
        val left = (offsetX() + rect.x * density).toInt().coerceIn(0, hostWidth - width)
        val top = (offsetY() + rect.y * density).toInt().coerceIn(0, hostHeight - height)

        for (index in 0 until overlay.childCount) {
            val child = overlay.getChildAt(index)
            val params = child.layoutParams as FrameLayout.LayoutParams
            params.width = width
            params.height = height
            params.gravity = Gravity.TOP or Gravity.START
            params.leftMargin = left
            params.topMargin = top
            child.layoutParams = params
            child.requestLayout()
        }

        if (overlay.visibility != View.VISIBLE) {
            overlay.visibility = View.INVISIBLE
            overlay.post {
                if (visible && !rect.isEmpty) overlay.visibility = View.VISIBLE
            }
        }
    }

    private fun offsetX(): Int = bridgeOffset()[0]
    private fun offsetY(): Int = bridgeOffset()[1]

    private fun bridgeOffset(): IntArray {
        val bridgeWebView = (activity as? BridgeActivity)?.bridge?.webView ?: return intArrayOf(0, 0)
        if (!bridgeWebView.isAttachedToWindow || !overlay.isAttachedToWindow) return intArrayOf(0, 0)
        val bridgeLocation = IntArray(2)
        val overlayLocation = IntArray(2)
        bridgeWebView.getLocationOnScreen(bridgeLocation)
        overlay.getLocationOnScreen(overlayLocation)
        return intArrayOf(
            bridgeLocation[0] - overlayLocation[0],
            bridgeLocation[1] - overlayLocation[1],
        )
    }

    /** Keyboard height, used by the information panel and by focus handling. */
    fun imeHeight(): Int {
        val insets = ViewCompat.getRootWindowInsets(overlay) ?: return 0
        return insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
    }

    fun systemBarInsets(): IntArray {
        val insets = ViewCompat.getRootWindowInsets(overlay) ?: return intArrayOf(0, 0, 0, 0)
        val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
        return intArrayOf(bars.left, bars.top, bars.right, bars.bottom)
    }

    fun bringToFront() {
        overlay.bringToFront()
    }

    fun devicePixelRatio(): Float = activity.resources.displayMetrics.density

    fun viewportCssWidth(): Int = rect.width

    fun viewportCssHeight(): Int = rect.height

    fun dpToPx(dp: Float): Float = TypedValue.applyDimension(
        TypedValue.COMPLEX_UNIT_DIP,
        dp,
        activity.resources.displayMetrics,
    )
}
