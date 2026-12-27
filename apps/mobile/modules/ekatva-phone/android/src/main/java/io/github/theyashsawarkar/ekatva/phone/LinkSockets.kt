package io.github.theyashsawarkar.ekatva.phone

import com.facebook.react.modules.websocket.WebSocketModule
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Proxy
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import okhttp3.Call
import okhttp3.Dispatcher
import okhttp3.Dns
import okhttp3.EventListener
import okhttp3.Protocol

/**
 * React Native's WebSockets, tuned for the link (2026-12-14).
 *
 * Every RN WebSocket comes from one shared OkHttp client, whose dispatcher
 * runs at most 5 calls per host, and a WebSocket holds its call for as long
 * as it lives. RN sends no pings, so a socket whose network went away (mobile
 * data, a new NAT address) was never noticed: it held its place until
 * Android's TCP keepalive ended it, about two hours later. A few of those,
 * plus attempts the phone had given up on (RN's close() does nothing before
 * the socket opens), filled all 5 places: every new attempt queued behind
 * them and reached the laptop only after the phone had stopped waiting.
 * The laptop saw a request every 15 s that never sent its handshake, and the
 * phone said "connecting" for hours (Dec 11: 16:54 to 18:45).
 *
 * Now the link's sockets have a dispatcher of their own with room to spare,
 * and OkHttp pings each one: a socket that doesn't answer within the interval
 * fails at once and gives its place back. ekatva-link (and the TypeScript
 * daemon's `ws`) answer pings, before and after the handshake.
 *
 * And the address it dials (also 2026-12-14): on the user's mobile data, IPv6
 * answers ping but TCP to Cloudflare over IPv6 hangs, while IPv4 connects in
 * half a second. OkHttp 4 tries the addresses in the order DNS gives them
 * (IPv6 first) and has no Happy Eyeballs, so every attempt waited out a
 * 10 s connect timeout on each IPv6 address and opened about 22 s in, after
 * the phone had given up at 10 s: "connecting" for good, on a good network.
 * Now each host's addresses alternate families, the family that last worked
 * first (IPv4 when nothing is known), and one address gets CONNECT_SECONDS:
 * a dead family costs a few seconds once, and then isn't tried first again.
 */
object LinkSockets {
  private const val PING_SECONDS = 30L

  private val dispatcher =
    Dispatcher().apply {
      maxRequests = 64
      maxRequestsPerHost = 32
    }

  /** One address's TCP connect; the next one is tried after it. */
  private const val CONNECT_SECONDS = 4L

  /** Per host: true when IPv4 last connected, false when IPv6 did. */
  private val v4Works = ConcurrentHashMap<String, Boolean>()

  /** Addresses alternating families, the one that last worked (else IPv4) first. */
  internal fun order(host: String, all: List<InetAddress>): List<InetAddress> {
    val (v4, v6) = all.partition { it is Inet4Address }
    val (first, second) = if (v4Works[host] ?: true) v4 to v6 else v6 to v4
    val out = ArrayList<InetAddress>(all.size)
    for (i in 0 until maxOf(first.size, second.size)) {
      first.getOrNull(i)?.let(out::add)
      second.getOrNull(i)?.let(out::add)
    }
    return out
  }

  private val dns =
    object : Dns {
      override fun lookup(hostname: String): List<InetAddress> =
        order(hostname, Dns.SYSTEM.lookup(hostname))
    }

  /** Remembers which family connected (or failed), for the next attempt to that host. */
  private val events =
    object : EventListener() {
      override fun connectEnd(
        call: Call,
        inetSocketAddress: InetSocketAddress,
        proxy: Proxy,
        protocol: Protocol?,
      ) {
        v4Works[call.request().url.host] = inetSocketAddress.address is Inet4Address
      }

      override fun connectFailed(
        call: Call,
        inetSocketAddress: InetSocketAddress,
        proxy: Proxy,
        protocol: Protocol?,
        ioe: java.io.IOException,
      ) {
        val host = call.request().url.host
        // The family tried first failed: the other goes first next time.
        if ((v4Works[host] ?: true) == (inetSocketAddress.address is Inet4Address))
          v4Works[host] = inetSocketAddress.address !is Inet4Address
      }
    }

  fun install() {
    WebSocketModule.setCustomClientBuilder { builder ->
      builder
        .dispatcher(dispatcher)
        .pingInterval(PING_SECONDS, TimeUnit.SECONDS)
        .dns(dns)
        .eventListener(events)
        .connectTimeout(CONNECT_SECONDS, TimeUnit.SECONDS)
    }
  }
}
