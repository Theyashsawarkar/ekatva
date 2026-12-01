/**
 * Who is on the other end of an ekatva-root.sock connection (2026-12-01,
 * the local pentest): the laptop's password, typed on the phone, goes only to
 * a real approval window, never to whatever program asked.
 *
 * The socket is 0600 in your runtime folder, so only your own programs reach
 * it, and an agent running as you is one of them: it could send a harmless
 * request ("run id") and, once you approved it on the phone, keep your sudo
 * password, good for anything. So before the password goes out:
 *
 * - the kernel says which process is on the other end (SO_PEERCRED, read by a
 *   tiny helper the socket is handed to: Node can't ask);
 * - that process is the main process of a systemd unit of yours that is one
 *   of the windows: dvarapala's (`dvarapala-<id>.service`, started by
 *   dvarapala with `env -i` and exactly its own environment, then
 *   `/usr/bin/python3 -I /usr/local/lib/dvarapala/dialog.py <dir>`) or
 *   pramana's (`pramana.service`, the root-owned unit file, no drop-ins, no
 *   environment added, nothing in your systemd's environment that loads code
 *   into a program, like LD_PRELOAD). systemd says what it started: the
 *   process itself isn't read (both windows make themselves non-dumpable, so
 *   their memory, the password's, is out of your programs' reach; that also
 *   hides their files from /proc, which the first version of this relied on);
 * - the interpreter and the scripts are root's alone;
 * - the kernel's ptrace protection is on (Yama, ptrace_scope 1 or more):
 *   started by systemd, the window isn't a child of anything that could read
 *   its memory.
 *
 * An agent could start the real window itself (`systemd-run`) with a request
 * of its own: that's fine, it's still the real window, showing and running
 * only what you approve, and the password stays inside it. Any doubt is a no.
 */
import { execFile, spawn } from "node:child_process";
import { readFileSync, realpathSync, statSync } from "node:fs";
import type { Socket } from "node:net";
import { dirname } from "node:path";

const DIALOG = "/usr/local/lib/dvarapala/dialog.py";
const PRAMANA = "/usr/local/lib/pramana/agent.py";
const PRAMANA_UNIT = "/usr/local/lib/systemd/user/pramana.service";
/** The window's own environment (bin/dvarapala's session_env): these keys only. */
const DIALOG_ENV = new Set([
  "WAYLAND_DISPLAY",
  "XDG_RUNTIME_DIR",
  "HOME",
  "LANG",
  "XDG_CONFIG_HOME",
  "XDG_DATA_HOME",
  "XDG_DATA_DIRS",
  "XDG_CACHE_HOME",
  "PATH",
  "DBUS_SESSION_BUS_ADDRESS",
]);
/** …and these with exactly these values (root-owned places, so no code or CSS of yours). */
const DIALOG_FIXED: Record<string, string> = {
  XDG_CONFIG_HOME: "/usr/local/lib/dvarapala/config",
  XDG_DATA_HOME: "/usr/local/lib/dvarapala/data",
  XDG_DATA_DIRS: "/usr/local/share:/usr/share",
  PATH: "/usr/local/bin:/usr/bin",
};
/** What would load code into a program your systemd starts (pramana inherits its environment). */
const LOADS_CODE =
  /^(LD_|GTK_MODULES$|GTK_PATH$|GIO_EXTRA_MODULES$|GDK_PIXBUF_MODULE|GTK_IM_MODULE_FILE$|GI_TYPELIB_PATH$|PYTHON)/;

export interface PeerDeps {
  /** The process on the other end (the kernel's SO_PEERCRED), or null. */
  peerPid(socket: Socket): Promise<number | null>;
  readProc(pid: number, file: string): string;
  /** `systemctl --user show UNIT -p …` as key → value. */
  unit(name: string): Promise<Record<string, string>>;
  /** `systemctl --user show-environment`. */
  managerEnv(): Promise<string>;
  realpath(path: string): string;
  stat(path: string): { uid: number; mode: number };
  ptraceScope(): number;
}

const rootsAlone = (s: { uid: number; mode: number }) => s.uid === 0 && (s.mode & 0o022) === 0;

/** argv of a unit's ExecStart, as `systemctl show` prints it. */
export function execArgv(execStart: string): string[] {
  const m = execStart.match(/argv\[\]=(.*?) ;/);
  return m?.[1] ? m[1].split(" ").filter(Boolean) : [];
}

/** null when the peer is a real approval window; otherwise why not, in words. */
export async function untrustedWindow(
  socket: Socket,
  d: PeerDeps = realDeps(),
): Promise<string | null> {
  try {
    if (d.ptraceScope() < 1)
      return "the kernel lets any of your programs read another's memory (kernel.yama.ptrace_scope is 0)";
    const pid = await d.peerPid(socket);
    if (!pid) return "can't tell who asked";
    const unit = d.readProc(pid, "cgroup").trim().split("/").at(-1);
    const isDialog = !!unit && /^dvarapala-[\w-]+\.service$/.test(unit);
    const isPramana = unit === "pramana.service";
    if (!unit || !(isDialog || isPramana)) return "it isn't dvarapala's or pramana's window";
    const u = await d.unit(unit);
    if (Number(u.MainPID) !== pid) return "it isn't that window's own process";
    if (u.DropInPaths || u.EnvironmentFiles || u.Environment)
      return `its unit has settings added (${unit})`;
    const argv = execArgv(u.ExecStart ?? "");
    let script: string;
    if (isDialog) {
      // /usr/bin/env -i K=V… /usr/bin/python3 -I dialog.py <dir>
      if (argv[0] !== "/usr/bin/env" || argv[1] !== "-i")
        return "it wasn't started as dvarapala starts it";
      let i = 2;
      for (; i < argv.length && (argv[i] as string).includes("="); i++) {
        const a = argv[i] as string;
        const k = a.slice(0, a.indexOf("="));
        const v = a.slice(a.indexOf("=") + 1);
        if (!DIALOG_ENV.has(k)) return `it was started with ${k} set`;
        if (k in DIALOG_FIXED && DIALOG_FIXED[k] !== v) return `it was started with ${k} changed`;
      }
      if (
        argv[i] !== "/usr/bin/python3" ||
        argv[i + 1] !== "-I" ||
        argv[i + 2] !== DIALOG ||
        argv.length !== i + 4
      )
        return "it wasn't started as dvarapala starts it";
      if (!u.FragmentPath?.startsWith("/run/user/")) return "its unit isn't one dvarapala made";
      script = DIALOG;
    } else {
      if (argv.join(" ") !== `/usr/bin/python3 -I ${PRAMANA}` || u.FragmentPath !== PRAMANA_UNIT)
        return "it isn't pramana's own unit";
      const loads = (await d.managerEnv()).split("\n").find((l) => LOADS_CODE.test(l));
      if (loads)
        return `your systemd's environment has ${loads.split("=")[0]} (it would load code into pramana)`;
      script = PRAMANA;
    }
    for (const f of [
      d.realpath("/usr/bin/python3"),
      d.realpath("/usr/bin/env"),
      script,
      dirname(script),
    ])
      if (!rootsAlone(d.stat(f))) return `${f} isn't root's alone`;
    return null;
  } catch {
    return "can't tell who asked";
  }
}

const run = (cmd: string, args: string[]) =>
  new Promise<string>((resolve, reject) =>
    execFile(cmd, args, { encoding: "utf8", timeout: 3000 }, (e, out) =>
      e ? reject(e) : resolve(out),
    ),
  );

/** SO_PEERCRED's pid, read by python3 from a copy of the socket handed to it as fd 3. */
const PEERCRED =
  "import socket,struct;s=socket.socket(fileno=3);print(struct.unpack('3i',s.getsockopt(socket.SOL_SOCKET,socket.SO_PEERCRED,12))[0]);s.detach()";

function realDeps(): PeerDeps {
  return {
    peerPid: (socket) =>
      new Promise((resolve) => {
        try {
          // The socket's fd as a number: the child gets a copy of the descriptor
          // and Node keeps the socket as it is. (Passing the socket itself, as
          // the first version did, made Node stop reading it: the window's
          // "done" never arrived and the request stayed "checking" for good.)
          const fd = (socket as unknown as { _handle?: { fd?: number } })._handle?.fd;
          if (typeof fd !== "number" || fd < 0) return resolve(null);
          const p = spawn("/usr/bin/python3", ["-I", "-c", PEERCRED], {
            stdio: ["ignore", "pipe", "ignore", fd],
            timeout: 3000,
          });
          let out = "";
          p.stdout?.on("data", (b: Buffer) => {
            out += b.toString();
          });
          p.on("error", () => resolve(null));
          p.on("close", (code) => resolve(code === 0 ? Number(out.trim()) || null : null));
        } catch {
          resolve(null);
        }
      }),
    readProc: (pid, file) => readFileSync(`/proc/${pid}/${file}`, "utf8"),
    unit: async (name) => {
      const out = await run("/usr/bin/systemctl", [
        "--user",
        "show",
        name,
        "-p",
        "MainPID",
        "-p",
        "ExecStart",
        "-p",
        "FragmentPath",
        "-p",
        "DropInPaths",
        "-p",
        "Environment",
        "-p",
        "EnvironmentFiles",
      ]);
      const o: Record<string, string> = {};
      for (const line of out.split("\n")) {
        const eq = line.indexOf("=");
        if (eq > 0) o[line.slice(0, eq)] = line.slice(eq + 1);
      }
      return o;
    },
    managerEnv: () => run("/usr/bin/systemctl", ["--user", "show-environment"]),
    realpath: (p) => realpathSync(p),
    stat: (p) => statSync(p),
    ptraceScope: () => Number(readFileSync("/proc/sys/kernel/yama/ptrace_scope", "utf8").trim()),
  };
}
