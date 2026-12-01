/**
 * Who is on the other end of an ekatva-root.sock connection (2026-12-01,
 * the local pentest): the laptop's password, typed on the phone, goes only to
 * a real approval window, never to whatever program asked.
 *
 * The socket is 0600 in your runtime folder, so only your own programs reach
 * it, and an agent running as you is one of them: it could send a harmless
 * request ("run id"), and once you approved it on the phone, get your sudo
 * password, good for anything. So before the password goes out, the peer
 * must be one of the windows that ask for root:
 *
 * - dvarapala's (`/usr/bin/python3 -I /usr/local/lib/dvarapala/dialog.py`) or
 *   pramana's (`… /usr/local/lib/pramana/agent.py`): the script and the
 *   interpreter root-owned, not writable by you, the process really running
 *   that interpreter;
 * - started by your systemd (its parent is the same `systemd --user` as this
 *   daemon's), not by the asker: with the kernel's ptrace protection (Yama,
 *   ptrace_scope 1 or more) no program of yours can then read its memory;
 * - with that protection on (at 0 any program of yours could read any other's
 *   memory, and no window is safe to hand the password to).
 *
 * Node can't read SO_PEERCRED, so the peer comes from the kernel's socket
 * table (`ss -xp`: our end's inode, its peer's inode, the process holding it)
 * and /proc. Any doubt is a no.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, readlinkSync, realpathSync, statSync } from "node:fs";
import type { Socket } from "node:net";
import { dirname } from "node:path";

/** The windows that may be given the laptop's password. */
export const TRUSTED_WINDOWS = [
  "/usr/local/lib/dvarapala/dialog.py",
  "/usr/local/lib/pramana/agent.py",
];

export interface PeerDeps {
  /** Our end of the socket: its inode (from /proc/self/fd), or null. */
  ourInode(socket: Socket): string | null;
  /** `ss -xpnH`'s output. */
  ss(): string;
  readProc(pid: number, file: string): string;
  readlink(path: string): string;
  realpath(path: string): string;
  stat(path: string): { uid: number; mode: number };
  /** This daemon's parent (your systemd --user). */
  ppid: number;
  ptraceScope(): number;
}

/** ss -xpnH lines by local inode: the peer's inode and the process holding it. */
export function parseSs(out: string): Map<string, { peer: string; pid: number | null }> {
  const by = new Map<string, { peer: string; pid: number | null }>();
  for (const line of out.split("\n")) {
    // u_str ESTAB 0 0 <local> <inode> <peer> <peer inode> [users:(("x",pid=1,fd=2))]
    const m = line.match(/^u_\w+\s+\S+\s+\d+\s+\d+\s+(.*?)\s+(\d+)\s+(\S+)\s+(\d+)(?:\s+(.*))?$/);
    if (!m) continue;
    const pid = m[5]?.match(/pid=(\d+)/)?.[1];
    by.set(m[2] as string, { peer: m[4] as string, pid: pid ? Number(pid) : null });
  }
  return by;
}

const notWritableByOthers = (s: { uid: number; mode: number }) =>
  s.uid === 0 && (s.mode & 0o022) === 0;

/** null when the peer is a real approval window; otherwise why not, in words. */
export function untrustedWindow(socket: Socket, d: PeerDeps = realDeps()): string | null {
  try {
    if (d.ptraceScope() < 1)
      return "the kernel lets any of your programs read another's memory (kernel.yama.ptrace_scope is 0)";
    const mine = d.ourInode(socket);
    if (!mine) return "can't tell who asked";
    const table = d.ss();
    const peer = parseSs(table).get(mine)?.peer;
    const pid = peer && peer !== "0" ? parseSs(table).get(peer)?.pid : null;
    if (!pid) return "can't tell who asked";
    const ppid = Number(d.readProc(pid, "status").match(/^PPid:\s+(\d+)/m)?.[1]);
    if (ppid !== d.ppid) return "it wasn't started by your systemd";
    const argv = d.readProc(pid, "cmdline").split("\0").filter(Boolean);
    const [interp, flag, script] = argv;
    if (!interp || flag !== "-I" || !script || !TRUSTED_WINDOWS.includes(script))
      return "it isn't dvarapala's or pramana's window";
    const exe = d.readlink(`/proc/${pid}/exe`);
    if (d.realpath(interp) !== exe) return "it isn't running the interpreter it names";
    for (const f of [exe, d.realpath(script), dirname(d.realpath(script))])
      if (!notWritableByOthers(d.stat(f))) return `${f} isn't root's alone`;
    return null;
  } catch {
    return "can't tell who asked";
  }
}

function realDeps(): PeerDeps {
  return {
    ourInode(socket) {
      const fd = (socket as unknown as { _handle?: { fd?: number } })._handle?.fd;
      if (typeof fd !== "number" || fd < 0) return null;
      return readlinkSync(`/proc/self/fd/${fd}`).match(/^socket:\[(\d+)\]$/)?.[1] ?? null;
    },
    ss: () =>
      execFileSync("/usr/bin/ss", ["-xpnH"], {
        encoding: "utf8",
        timeout: 3000,
        maxBuffer: 8 << 20,
      }),
    readProc: (pid, file) => readFileSync(`/proc/${pid}/${file}`, "utf8"),
    readlink: (p) => readlinkSync(p),
    realpath: (p) => realpathSync(p),
    stat: (p) => statSync(p),
    ppid: process.ppid,
    ptraceScope: () => Number(readFileSync("/proc/sys/kernel/yama/ptrace_scope", "utf8").trim()),
  };
}
