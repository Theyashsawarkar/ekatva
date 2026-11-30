package io.github.theyashsawarkar.ekatva.phone

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import java.io.File
import java.io.FileOutputStream

/**
 * PDFs read in the app (Android's own PdfRenderer: no library). A page is
 * drawn at the width asked for (sharper when zoomed in) on white, saved as a
 * PNG in the cache, and handed back as a file: uri the image view shows. One
 * document is kept open at a time: reading pages one after another doesn't
 * reopen it.
 */
object Pdf {
  private var path: String? = null
  private var fd: ParcelFileDescriptor? = null
  private var renderer: PdfRenderer? = null

  private fun open(uri: String): PdfRenderer {
    val p = Uri.parse(uri).path ?: uri
    if (p == path) renderer?.let { return it }
    close()
    val f = ParcelFileDescriptor.open(File(p), ParcelFileDescriptor.MODE_READ_ONLY)
    val r = PdfRenderer(f)
    path = p
    fd = f
    renderer = r
    return r
  }

  @Synchronized
  fun close() {
    try { renderer?.close() } catch (_: Exception) {}
    try { fd?.close() } catch (_: Exception) {}
    renderer = null
    fd = null
    path = null
  }

  /** Its pages, and each page's size in points (72 a inch). */
  @Synchronized
  fun info(uri: String): Map<String, Any> {
    val r = open(uri)
    val sizes = (0 until r.pageCount).map { i ->
      r.openPage(i).use { mapOf("width" to it.width.toDouble(), "height" to it.height.toDouble()) }
    }
    return mapOf("pages" to r.pageCount.toDouble(), "sizes" to sizes)
  }

  /** Page `index` drawn `width` pixels wide: a file: uri to its PNG. */
  @Synchronized
  fun page(context: Context, uri: String, index: Int, width: Int): String {
    val r = open(uri)
    require(index in 0 until r.pageCount) { "no page ${index + 1}" }
    val w = width.coerceIn(200, 4096)
    val dir = File(context.cacheDir, "pdf").apply { mkdirs() }
    val key = "${(path ?: uri).hashCode().toUInt()}-$index-$w.png"
    val out = File(dir, key)
    if (out.exists()) return Uri.fromFile(out).toString()
    r.openPage(index).use { pg ->
      val h = (w.toDouble() * pg.height / pg.width).toInt().coerceAtLeast(1)
      val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
      bmp.eraseColor(Color.WHITE)
      pg.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
      FileOutputStream(out).use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
      bmp.recycle()
    }
    // Keep the cache small: the newest 60 pages.
    dir.listFiles()?.sortedByDescending { it.lastModified() }?.drop(60)?.forEach { it.delete() }
    return Uri.fromFile(out).toString()
  }
}
