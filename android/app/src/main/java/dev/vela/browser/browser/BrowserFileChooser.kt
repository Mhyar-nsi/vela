package dev.vela.browser.browser

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.MediaStore
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import java.io.File

/**
 * `<input type="file">` support.
 *
 * Documents go through ACTION_OPEN_DOCUMENT with the page's MIME restrictions and multiple
 * selection when the page allows it. Camera capture is offered only when the page explicitly
 * requests it, and requires the camera runtime permission first (declaring the permission and
 * then not holding it makes ACTION_IMAGE_CAPTURE fail).
 */
class BrowserFileChooser(
    private val activity: AppCompatActivity,
    private val broker: RuntimePermissionBroker,
) {

    private var pending: ValueCallback<Array<Uri>>? = null
    private var cameraUri: Uri? = null

    fun show(
        tab: BrowserTab,
        callback: ValueCallback<Array<Uri>>,
        params: WebChromeClient.FileChooserParams?,
    ): Boolean {
        cancel()
        pending = callback
        val accept = params?.acceptTypes?.mapNotNull { type ->
            type.substringBefore(';').trim().takeIf { it.isNotEmpty() }
        } ?: emptyList()
        val wantsImage = accept.isEmpty() || accept.any { it.startsWith("image/") }
        val captureRequested = params?.isCaptureEnabled == true && wantsImage

        if (captureRequested) {
            if (broker.isGranted(Manifest.permission.CAMERA)) {
                launchCamera()
            } else {
                broker.request(listOf(Manifest.permission.CAMERA)) { outcome ->
                    if (outcome[Manifest.permission.CAMERA] == true) launchCamera() else fail()
                }
            }
            return true
        }

        val multiple = params?.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = if (accept.size == 1) accept.first() else "*/*"
            if (accept.size > 1) putExtra(Intent.EXTRA_MIME_TYPES, accept.toTypedArray())
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        return try {
            activity.startActivityForResult(intent, REQUEST_FILES)
            true
        } catch (_: Exception) {
            fail()
            false
        }
    }

    private fun launchCamera() {
        val directory = File(activity.cacheDir, "camera").apply { mkdirs() }
        val file = File(directory, "capture_${System.currentTimeMillis()}.jpg")
        cameraUri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", file)
        val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
            putExtra(MediaStore.EXTRA_OUTPUT, cameraUri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            clipData = android.content.ClipData.newRawUri("capture", cameraUri)
        }
        try {
            activity.startActivityForResult(intent, REQUEST_CAMERA)
        } catch (_: Exception) {
            fail()
        }
    }

    fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?): Boolean {
        if (requestCode != REQUEST_FILES && requestCode != REQUEST_CAMERA) return false
        val callback = pending
        pending = null
        if (callback == null) {
            cameraUri = null
            return true
        }
        if (resultCode != Activity.RESULT_OK) {
            callback.onReceiveValue(null)
            cameraUri = null
            return true
        }
        if (requestCode == REQUEST_CAMERA) {
            val uri = cameraUri
            callback.onReceiveValue(if (uri != null) arrayOf(uri) else null)
            cameraUri = null
            return true
        }
        val clip = data?.clipData
        val uris: Array<Uri>? = when {
            clip != null -> Array(clip.itemCount) { index -> clip.getItemAt(index).uri }
            data?.data != null -> arrayOf(data.data as Uri)
            else -> null
        }
        callback.onReceiveValue(uris)
        return true
    }

    fun cancel() {
        pending?.onReceiveValue(null)
        pending = null
        cameraUri = null
    }

    private fun fail() {
        pending?.onReceiveValue(null)
        pending = null
        cameraUri = null
    }

    companion object {
        private const val REQUEST_FILES = 7101
        private const val REQUEST_CAMERA = 7102
    }
}
