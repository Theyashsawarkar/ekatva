package io.github.theyashsawarkar.ekatva.phone

import android.content.Context
import android.os.Environment
import android.os.StatFs
import android.provider.MediaStore

/**
 * What fills the phone, by kind (2026-12-01), for Files: the storage's size
 * and free space, then pictures, videos, music, APKs, archives and PDFs &
 * documents, each with its size, how many, and its biggest files. Read from
 * Android's own index of the files (MediaStore, with the all-files access
 * ekatva has), so it's quick; a file's kind is its extension (the laptop's
 * scan uses the same list). Hidden folders are left out.
 */
object StorageKinds {
  private val EXT: Map<String, String> = buildMap {
    for (e in "jpg jpeg png gif webp heic heif bmp svg dng raw tif tiff avif".split(" ")) put(e, "pictures")
    for (e in "mp4 mkv mov avi webm m4v 3gp flv wmv mpg mpeg".split(" ")) put(e, "videos")
    for (e in "mp3 flac ogg opus m4a wav aac wma alac".split(" ")) put(e, "music")
    for (e in "apk apks xapk aab".split(" ")) put(e, "apks")
    for (e in "zip rar 7z tar gz tgz bz2 xz zst iso jar".split(" ")) put(e, "archives")
    for (e in "pdf doc docx odt rtf txt md epub xls xlsx ods ppt pptx odp csv".split(" ")) put(e, "docs")
  }
  private const val TOP = 30
  private const val RECENT = 12

  fun read(context: Context): Map<String, Any?> {
    val root = Environment.getExternalStorageDirectory()
    val st = StatFs(root.path)
    val bytes = HashMap<String, Long>()
    val counts = HashMap<String, Int>()
    val tops = HashMap<String, MutableList<Pair<String, Long>>>()
    val uri = MediaStore.Files.getContentUri("external")
    @Suppress("DEPRECATION")
    val cols = arrayOf(
      MediaStore.Files.FileColumns.DATA,
      MediaStore.Files.FileColumns.SIZE,
      MediaStore.Files.FileColumns.DATE_MODIFIED,
    )
    // The newest files (any kind, not folders), for Files' "Recent".
    val recent = mutableListOf<Triple<String, Long, Long>>()
    try {
      // Files only (a folder's size is 0): fewer rows to go through.
      val sel = "${MediaStore.Files.FileColumns.SIZE} > 0"
      context.contentResolver.query(uri, cols, sel, null, null)?.use { c ->
        val iPath = c.getColumnIndexOrThrow(cols[0])
        val iSize = c.getColumnIndexOrThrow(cols[1])
        val iTime = c.getColumnIndexOrThrow(cols[2])
        while (c.moveToNext()) {
          val path = c.getString(iPath) ?: continue
          if (path.contains("/.")) continue
          val size = c.getLong(iSize)
          val dot = path.lastIndexOf('.')
          if (size > 0 && dot > path.lastIndexOf('/')) {
            val at = c.getLong(iTime)
            if (recent.size < RECENT || at > recent.last().third) {
              val i = recent.indexOfFirst { it.third < at }.let { if (it < 0) recent.size else it }
              recent.add(i, Triple(path, size, at))
              if (recent.size > RECENT) recent.removeAt(recent.size - 1)
            }
          }
          if (dot < 0 || dot < path.lastIndexOf('/')) continue
          val kind = EXT[path.substring(dot + 1).lowercase()] ?: continue
          if (size <= 0) continue
          bytes[kind] = (bytes[kind] ?: 0L) + size
          counts[kind] = (counts[kind] ?: 0) + 1
          val top = tops.getOrPut(kind) { mutableListOf() }
          if (top.size < TOP || size > top.last().second) {
            val at = top.indexOfFirst { it.second < size }.let { if (it < 0) top.size else it }
            top.add(at, path to size)
            if (top.size > TOP) top.removeAt(top.size - 1)
          }
        }
      }
    } catch (e: Exception) {
      // no access at all: just the space
    }
    // Without all-files access (Android 11+), MediaStore answers with only this
    // app's own files: the kinds would all look empty. Say so instead.
    val limited = android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R &&
      !Environment.isExternalStorageManager()
    val kinds = listOf("pictures", "videos", "music", "apks", "archives", "docs").map { k ->
      mapOf(
        "kind" to k,
        "bytes" to (bytes[k] ?: 0L).toDouble(),
        "count" to (counts[k] ?: 0).toDouble(),
        "top" to (tops[k] ?: emptyList()).map { (p, s) ->
          mapOf("path" to p, "name" to p.substringAfterLast('/'), "size" to s.toDouble())
        },
      )
    }
    return mapOf(
      "total" to (st.blockCountLong * st.blockSizeLong).toDouble(),
      "free" to (st.availableBlocksLong * st.blockSizeLong).toDouble(),
      "root" to root.path,
      "limited" to limited,
      "kinds" to kinds,
      "recent" to recent.map { (p, s, t) ->
        mapOf("path" to p, "name" to p.substringAfterLast('/'), "size" to s.toDouble(), "at" to (t * 1000).toDouble())
      },
    )
  }
}
