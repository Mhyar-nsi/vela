package dev.vela.browser.browser

import android.content.pm.PackageManager
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat

/**
 * All Android runtime-permission requests funnel through one place so the activity only has to
 * forward `onRequestPermissionsResult` once. Callbacks are keyed by request code; a result that
 * nobody is waiting for is ignored instead of being mistaken for a web permission answer.
 */
class RuntimePermissionBroker(private val activity: AppCompatActivity) {

    private val pending = mutableMapOf<Int, (Map<String, Boolean>) -> Unit>()
    private var nextRequestCode = 4200

    fun isGranted(permission: String): Boolean =
        ContextCompat.checkSelfPermission(activity, permission) == PackageManager.PERMISSION_GRANTED

    fun request(permissions: List<String>, callback: (Map<String, Boolean>) -> Unit) {
        val unresolved = permissions.filterNot { isGranted(it) }
        if (unresolved.isEmpty()) {
            callback(permissions.associateWith { true })
            return
        }
        val code = nextRequestCode++
        pending[code] = callback
        ActivityCompat.requestPermissions(activity, unresolved.toTypedArray(), code)
    }

    /** @return true when the result belonged to this broker. */
    fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ): Boolean {
        val callback = pending.remove(requestCode) ?: return false
        val outcome = permissions.mapIndexed { index, permission ->
            permission to (grantResults.getOrNull(index) == PackageManager.PERMISSION_GRANTED)
        }.toMap()
        callback(outcome)
        return true
    }

    fun hasPending(): Boolean = pending.isNotEmpty()
}
