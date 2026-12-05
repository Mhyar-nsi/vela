package dev.vela.browser.browser

import android.Manifest
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import java.util.UUID

/**
 * Website permission prompts.
 *
 * Nothing is granted implicitly. A request is held open, reported to React, and only resolved
 * when the user answers — after which any required Android runtime permission is requested.
 * The WebView is told to *not* cache the decision (`retain = false`) because this app owns
 * per-site memory in IndexedDB; two sources of truth would drift apart.
 */
class BrowserPermissionManager(
    private val broker: RuntimePermissionBroker,
    private val events: BrowserEventManager,
) {

    private data class PendingWeb(
        val request: PermissionRequest,
        val tabId: String,
        val origin: String,
        val kind: String,
    )

    private data class PendingGeo(
        val callback: GeolocationPermissions.Callback,
        val tabId: String,
        val origin: String,
    )

    private val web = mutableMapOf<String, PendingWeb>()
    private val geo = mutableMapOf<String, PendingGeo>()

    fun requestWebPermission(tab: BrowserTab, request: PermissionRequest) {
        val origin = request.origin?.toString() ?: "unknown"
        val resources = request.resources ?: emptyArray()
        val kind = when {
            resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE) &&
                resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE) -> "cameraAndMicrophone"
            resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE) -> "camera"
            resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE) -> "microphone"
            else -> "protectedMedia"
        }
        val requestId = "perm_${UUID.randomUUID().toString().replace("-", "").take(20)}"
        web[requestId] = PendingWeb(request, tab.id, origin, kind)
        events.emit("permission") {
            put("requestId", requestId)
            put("kind", kind)
            put("origin", origin)
            put("tabId", tab.id)
        }
    }

    fun requestGeolocation(tab: BrowserTab, origin: String, callback: GeolocationPermissions.Callback) {
        val requestId = "perm_${UUID.randomUUID().toString().replace("-", "").take(20)}"
        geo[requestId] = PendingGeo(callback, tab.id, origin)
        events.emit("permission") {
            put("requestId", requestId)
            put("kind", "geolocation")
            put("origin", origin)
            put("tabId", tab.id)
        }
    }

    fun cancelWebPermission(request: PermissionRequest) {
        val entry = web.entries.firstOrNull { it.value.request === request } ?: return
        web.remove(entry.key)
    }

    fun respond(requestId: String, allow: Boolean, remember: Boolean) {
        web.remove(requestId)?.let { pending ->
            if (!allow) {
                pending.request.deny()
                return
            }
            val resources = pending.request.resources ?: emptyArray()
            val needed = buildList {
                if (resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) add(Manifest.permission.CAMERA)
                if (resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) add(Manifest.permission.RECORD_AUDIO)
            }
            if (needed.isEmpty()) {
                pending.request.grant(resources)
                return
            }
            broker.request(needed) { outcome ->
                if (outcome.values.all { it }) pending.request.grant(resources) else pending.request.deny()
            }
            return
        }

        geo.remove(requestId)?.let { pending ->
            if (!allow) {
                pending.callback.invoke(pending.origin, false, false)
                return
            }
            broker.request(listOf(Manifest.permission.ACCESS_FINE_LOCATION)) { outcome ->
                val granted = outcome[Manifest.permission.ACCESS_FINE_LOCATION] == true
                pending.callback.invoke(pending.origin, granted, false)
            }
            if (remember) {
                // Remembering is handled by React in IndexedDB; nothing extra to do here.
            }
        }
    }
}
