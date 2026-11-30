package io.github.theyashsawarkar.ekatva.phone

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import java.io.File

/**
 * "Download to the phone": the file saved where the phone keeps such things,
 * through MediaStore (no storage permission on Android 10 and later): a
 * picture in Pictures/ekatva, where the gallery shows it; anything else in
 * Download/ekatva. Written while marked pending, so nothing sees half a file.
 */
object Saver {
  /** Saves a cached file (a file: uri) under `name`: where it went ("Download/ekatva/x.pdf"). */
  fun save(context: Context, uri: String, name: String, mime: String): String {
    val src = File(Uri.parse(uri).path ?: uri)
    require(src.isFile) { "nothing to save: the file didn't arrive" }
    val picture = mime.startsWith("image/")
    val dir = (if (picture) Environment.DIRECTORY_PICTURES else Environment.DIRECTORY_DOWNLOADS) + "/ekatva"
    val collection =
      if (picture) MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
      else MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
    val values = ContentValues().apply {
      put(MediaStore.MediaColumns.DISPLAY_NAME, name)
      put(MediaStore.MediaColumns.MIME_TYPE, mime.ifEmpty { "application/octet-stream" })
      put(MediaStore.MediaColumns.RELATIVE_PATH, dir)
      put(MediaStore.MediaColumns.IS_PENDING, 1)
    }
    val resolver = context.contentResolver
    val dest = resolver.insert(collection, values) ?: throw Exception("the phone wouldn't make $name")
    try {
      resolver.openOutputStream(dest)?.use { out -> src.inputStream().use { it.copyTo(out) } }
        ?: throw Exception("the phone wouldn't open $name to write it")
      values.clear()
      values.put(MediaStore.MediaColumns.IS_PENDING, 0)
      resolver.update(dest, values, null, null)
    } catch (e: Exception) {
      resolver.delete(dest, null, null)
      throw e
    }
    // MediaStore may have renamed it ("x (1).pdf") when the name was taken.
    val saved = resolver.query(dest, arrayOf(MediaStore.MediaColumns.DISPLAY_NAME), null, null, null)?.use {
      if (it.moveToFirst()) it.getString(0) else null
    } ?: name
    return "$dir/$saved"
  }
}
