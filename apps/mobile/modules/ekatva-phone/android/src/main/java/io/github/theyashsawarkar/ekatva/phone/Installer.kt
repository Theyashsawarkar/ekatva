package io.github.theyashsawarkar.ekatva.phone

import android.Manifest
import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

/**
 * Installing, updating and uninstalling apps the laptop sends (core/packages.ts
 * decides what may happen; this does it). Android's own PackageInstaller:
 *
 * - a new app: Android asks you (its dialog). With ekatva on the screen the
 *   dialog opens at once; otherwise a notification opens it (Android doesn't
 *   let an app in the background start a screen);
 * - an update of an app ekatva installed: no question on Android 12 and later
 *   (USER_ACTION_NOT_REQUIRED: the installer of record may update its own);
 * - uninstalling: Android asks you, the same way.
 *
 * Each answer (installed, you said no, failed) comes back to the waiting call.
 */
object Installer {
  private const val ACTION = "io.github.theyashsawarkar.ekatva.INSTALL_STATUS"
  private const val CHANNEL = "ekatva-install"
  private val waiting = ConcurrentHashMap<Int, (Map<String, Any>) -> Unit>()
  @Volatile private var registered = false

  data class Answer(val ok: Boolean, val cancelled: Boolean, val message: String)

  private fun sha256(bytes: ByteArray): String =
    MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

  private fun certOf(info: PackageInfo?): String {
    val signers = info?.signingInfo?.let {
      if (it.hasMultipleSigners()) it.apkContentsSigners else it.signingCertificateHistory
    }
    return signers?.firstOrNull()?.toByteArray()?.let(::sha256) ?: ""
  }

  /** What an APK is, without installing it. */
  fun apkInfo(context: Context, path: String): Map<String, Any> {
    val pm = context.packageManager
    val info = pm.getPackageArchiveInfo(path, PackageManager.GET_SIGNING_CERTIFICATES)
      ?: throw Exception("not an APK Android can read")
    // The label comes from the APK itself once Android knows where it is.
    info.applicationInfo?.let { it.sourceDir = path; it.publicSourceDir = path }
    val label = info.applicationInfo?.loadLabel(pm)?.toString() ?: info.packageName
    return mapOf(
      "package" to info.packageName,
      "label" to label,
      "versionName" to (info.versionName ?: ""),
      "versionCode" to info.longVersionCode.toDouble(),
      "cert" to certOf(info),
      // The file's own hash, so the phone can check it's the build the laptop offered.
      "sha256" to fileSha256(path),
    )
  }

  private fun fileSha256(path: String): String {
    val md = MessageDigest.getInstance("SHA-256")
    java.io.File(path).inputStream().use { input ->
      val buf = ByteArray(1 shl 16)
      while (true) {
        val n = input.read(buf)
        if (n < 0) break
        md.update(buf, 0, n)
      }
    }
    return md.digest().joinToString("") { "%02x".format(it) }
  }

  /** The installed app, if it's there (and visible to ekatva: one it installed). */
  fun installed(context: Context, pkg: String): Map<String, Any>? = try {
    val info = context.packageManager.getPackageInfo(pkg, PackageManager.GET_SIGNING_CERTIFICATES)
    mapOf(
      "versionName" to (info.versionName ?: ""),
      "versionCode" to info.longVersionCode.toDouble(),
      "cert" to certOf(info),
    )
  } catch (_: PackageManager.NameNotFoundException) {
    null
  }

  private fun listen(context: Context) {
    if (registered) return
    synchronized(this) {
      if (registered) return
      val receiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context, intent: Intent) {
          val id = intent.getIntExtra("ekatva.id", -1)
          val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
          if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            @Suppress("DEPRECATION")
            val confirm = if (Build.VERSION.SDK_INT >= 33)
              intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
            else intent.getParcelableExtra(Intent.EXTRA_INTENT)
            if (confirm != null) ask(c.applicationContext, id, confirm, intent.getStringExtra("ekatva.what") ?: "an app")
            return
          }
          val done = waiting.remove(id) ?: return
          cancelAsk(c, id)
          val msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: ""
          done(
            mapOf(
              "ok" to (status == PackageInstaller.STATUS_SUCCESS),
              "cancelled" to (status == PackageInstaller.STATUS_FAILURE_ABORTED),
              "message" to msg,
            ),
          )
        }
      }
      val filter = IntentFilter(ACTION)
      if (Build.VERSION.SDK_INT >= 33)
        context.applicationContext.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
      else context.applicationContext.registerReceiver(receiver, filter)
      registered = true
    }
  }

  /** Android wants your answer: its screen now, or a notification that opens it. */
  private var activity: () -> Activity? = { null }

  fun useActivity(get: () -> Activity?) {
    activity = get
  }

  private fun ask(context: Context, id: Int, confirm: Intent, what: String) {
    confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    val a = activity()
    if (a != null && !a.isFinishing) {
      try {
        a.startActivity(confirm)
        return
      } catch (_: Exception) {}
    }
    val nm = context.getSystemService(NotificationManager::class.java)
    if (nm.getNotificationChannel(CHANNEL) == null)
      nm.createNotificationChannel(
        NotificationChannel(CHANNEL, "Installing apps from the laptop", NotificationManager.IMPORTANCE_HIGH),
      )
    val tap = PendingIntent.getActivity(
      context, id, confirm, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    val n = Notification.Builder(context, CHANNEL)
      .setSmallIcon(android.R.drawable.stat_sys_download_done)
      .setContentTitle("The laptop wants to $what")
      .setContentText("Tap to see it and answer")
      .setContentIntent(tap)
      .setAutoCancel(true)
      .build()
    nm.notify(20_000 + id, n)
  }

  private fun cancelAsk(context: Context, id: Int) {
    context.getSystemService(NotificationManager::class.java)?.cancel(20_000 + id)
  }

  private fun sender(context: Context, id: Int, what: String) = PendingIntent.getBroadcast(
    context,
    id,
    Intent(ACTION).setPackage(context.packageName).putExtra("ekatva.id", id).putExtra("ekatva.what", what),
    // Mutable: the installer fills in the status.
    PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
  ).intentSender

  /** Installs an APK; `done` gets the outcome (after your answer, when Android asks). */
  fun install(context: Context, path: String, label: String, done: (Map<String, Any>) -> Unit) {
    listen(context)
    val pi = context.packageManager.packageInstaller
    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
    if (Build.VERSION.SDK_INT >= 31)
      params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
    val file = File(path)
    params.setSize(file.length())
    val id = pi.createSession(params)
    waiting[id] = done
    try {
      pi.openSession(id).use { session ->
        session.openWrite("base.apk", 0, file.length()).use { out ->
          file.inputStream().use { it.copyTo(out) }
          session.fsync(out)
        }
        session.commit(sender(context, id, "install $label"))
      }
    } catch (e: Exception) {
      waiting.remove(id)
      try { pi.abandonSession(id) } catch (_: Exception) {}
      throw e
    }
  }

  /** Uninstalls; Android asks you. */
  fun uninstall(context: Context, pkg: String, label: String, done: (Map<String, Any>) -> Unit) {
    listen(context)
    val id = (System.nanoTime() and 0x3fffffff).toInt()
    waiting[id] = done
    context.packageManager.packageInstaller.uninstall(pkg, sender(context, id, "uninstall $label"))
  }

  fun open(context: Context, pkg: String) {
    val intent = context.packageManager.getLaunchIntentForPackage(pkg)
      ?: throw Exception("$pkg has nothing to open")
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    context.startActivity(intent)
  }

  /**
   * An app's log lines (logcat, by its user id). Without READ_LOGS (granted
   * once over USB) Android shows only ekatva's own lines: `complete` says so.
   */
  fun logs(context: Context, pkg: String, lines: Int, crashes: Boolean): Map<String, Any> {
    val uid = context.packageManager.getApplicationInfo(pkg, 0).uid
    // No "-t N" here: this phone's logcat takes the last N lines of everything
    // first and then filters by uid, which left nothing (2026-11-30). Its own
    // lines, then the last `lines` of them kept here.
    val cmd = mutableListOf("logcat", "-d", "-v", "threadtime", "--uid=$uid")
    if (crashes) cmd.addAll(listOf("-b", "crash"))
    val want = lines.coerceIn(1, 5000)
    val p = ProcessBuilder(cmd).redirectErrorStream(true).start()
    val kept = ArrayDeque<String>(want)
    p.inputStream.bufferedReader().useLines { all ->
      for (line in all) {
        if (line.startsWith("--------- beginning of")) continue
        if (kept.size == want) kept.removeFirst()
        kept.addLast(line)
      }
    }
    val text = kept.joinToString("\n")
    p.waitFor()
    val complete = context.checkSelfPermission(Manifest.permission.READ_LOGS) == PackageManager.PERMISSION_GRANTED
    return mapOf("text" to text, "complete" to complete)
  }

  // ------------------------------------------------- progress notifications
  private const val PROGRESS = "ekatva-install-progress"

  /**
   * One notification per install, updated in place: a bar while it downloads
   * (`max` > 0), a moving bar while it waits or installs (`max` 0, ongoing),
   * then how it ended (not ongoing: it can be swiped away). Quiet (low
   * importance, alerts once). A tap opens ekatva's Apps page.
   */
  fun progress(context: Context, key: String, title: String, text: String, max: Int, now: Int, ongoing: Boolean) {
    val nm = context.getSystemService(NotificationManager::class.java) ?: return
    if (nm.getNotificationChannel(PROGRESS) == null)
      nm.createNotificationChannel(
        NotificationChannel(PROGRESS, "Apps on their way from the laptop", NotificationManager.IMPORTANCE_LOW),
      )
    val open = Intent(Intent.ACTION_VIEW, Uri.parse("ekatva://apps"))
      .setPackage(context.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    val tap = PendingIntent.getActivity(
      context, progressId(key), open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    val b = Notification.Builder(context, PROGRESS)
      .setSmallIcon(if (ongoing) android.R.drawable.stat_sys_download else R.drawable.ic_stat_ekatva)
      .setContentTitle(title)
      .setContentText(text)
      .setContentIntent(tap)
      .setOnlyAlertOnce(true)
      .setOngoing(ongoing)
      .setAutoCancel(!ongoing)
      .setCategory(Notification.CATEGORY_PROGRESS)
    if (ongoing) b.setProgress(max.coerceAtLeast(0), now.coerceIn(0, max.coerceAtLeast(0)), max <= 0)
    nm.notify(progressId(key), b.build())
  }

  fun progressClose(context: Context, key: String) {
    context.getSystemService(NotificationManager::class.java)?.cancel(progressId(key))
  }

  private fun progressId(key: String) = 30_000 + (key.hashCode() and 0xffff)
}
