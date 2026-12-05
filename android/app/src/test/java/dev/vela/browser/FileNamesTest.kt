package dev.vela.browser

import dev.vela.browser.browser.FileNames
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FileNamesTest {

    @Test
    fun `path traversal is flattened into a single file name`() {
        val name = FileNames.sanitise("../../etc/passwd", "download")
        assertEquals(".._.._etc_passwd", name)
        assertFalse(name.contains("/"))
    }

    @Test
    fun `windows reserved characters are replaced`() {
        val name = FileNames.sanitise("report:2026?.pdf", "download")
        assertEquals("report_2026_.pdf", name)
    }

    @Test
    fun `empty names fall back`() {
        assertEquals("page.html", FileNames.sanitise("   ", "page.html"))
    }

    @Test
    fun `long names are truncated`() {
        val name = FileNames.sanitise("a".repeat(400) + ".pdf", "download")
        assertTrue(name.length <= 120)
    }

    @Test
    fun `trailing dots are removed`() {
        assertEquals("file", FileNames.sanitise("file.", "download"))
    }
}
