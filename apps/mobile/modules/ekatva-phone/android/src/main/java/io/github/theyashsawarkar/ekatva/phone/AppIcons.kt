package io.github.theyashsawarkar.ekatva.phone

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.util.Base64
import java.io.ByteArrayOutputStream

/**
 * Another app's own launcher icon, as a PNG (base64) the screen shows: the
 * Apps tab's linked and installed apps (2026-12-01). Drawn at the size asked
 * (pixels, already times the screen's density), read once per app, size and
 * version, then kept. Null when the app isn't there (not kept).
 */
object AppIcons {
  private val cache = object : LinkedHashMap<String, String>(64, 0.75f, true) {
    override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, String>?) = size > 96
  }

  fun png(context: Context, pkg: String, px: Int): String? {
    val size = px.coerceIn(24, 256)
    // Keyed by when the app was last installed or updated: a new version's icon is read again.
    val updated = try {
      context.packageManager.getPackageInfo(pkg, 0).lastUpdateTime
    } catch (e: Exception) {
      return null // not installed (a miss isn't kept: it may be installed later)
    }
    val key = "$pkg@$size@$updated"
    synchronized(cache) { cache[key]?.let { return it } }
    val got = try {
      val d = context.packageManager.getApplicationIcon(pkg)
      val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
      d.setBounds(0, 0, size, size)
      d.draw(Canvas(bmp))
      val out = ByteArrayOutputStream()
      bmp.compress(Bitmap.CompressFormat.PNG, 100, out)
      Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    } catch (e: Exception) {
      return null
    }
    synchronized(cache) { cache[key] = got }
    return got
  }
}
