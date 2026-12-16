/**
 * Is the desktop up? After a login from the phone (2026-12-03) the session
 * opened, ekatva attached, and sway never started: the laptop showed a bare
 * console cursor and the phone thought all was well. So the phone asks this,
 * and follows the login until the desktop really answers.
 *
 *   up        a Wayland compositor answers on a socket in XDG_RUNTIME_DIR
 *   starting  logged in at the seat (a logind session on seat0), no compositor yet
 *   none      no session at the seat (only ssh, or lingering): nothing to wait for
 *
 * A phone login runs sway inside ekatva-greeter's wrapper (its pid in
 * $XDG_RUNTIME_DIR/ekatva-desktop/wrapper): there, "Start the desktop"
 * stops the stuck sway and the wrapper starts it again, in the same seat
 * session (only a process in that session can take the screen). Without the
 * wrapper (a login typed at the laptop) the phone offers Log out instead.
 */
import { execFile } from "node:child_process";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createConnection } from "node:net";
import { uptime } from "node:os";
import { join } from "node:path";
import type { Done, Status } from "@ekatva/protocol";
import { TRPCError } from "@trpc/server";

export type Desktop = NonNullable<Status["desktop"]>;

export interface DesktopDeps {
  runtimeDir: string;
  uid: number;
  /** Runs a command, its stdout (rejects on failure). */
  run(cmd: string, args: string[]): Promise<string>;
  /** Can a client connect to this Wayland socket? */
  answers(path: string): Promise<boolean>;
  kill(pid: number, signal: NodeJS.Signals): void;
  /** Every process of this user named `name` (by /proc/<pid>/comm). */
  pids(name: string): number[];
  alive(pid: number): boolean;
  now(): number;
  /** Since boot, in ms (logind's session times are monotonic). */
  uptimeMs(): number;
}

export function realDeps(): DesktopDeps {
  const uid = process.getuid?.() ?? 0;
  return {
    runtimeDir: process.env.XDG_RUNTIME_DIR ?? `/run/user/${uid}`,
    uid,
    run: (cmd, args) =>
      new Promise((resolve, reject) =>
        execFile(cmd, args, { timeout: 5000, maxBuffer: 1 << 20 }, (err, out) =>
          err ? reject(err) : resolve(String(out)),
        ),
      ),
    answers: (path) =>
      new Promise((resolve) => {
        const s = createConnection(path);
        const t = setTimeout(() => done(false), 1500);
        function done(ok: boolean) {
          clearTimeout(t);
          s.destroy();
          resolve(ok);
        }
        s.once("connect", () => done(true));
        s.once("error", () => done(false));
      }),
    kill: (pid, signal) => process.kill(pid, signal),
    pids: (name) => {
      const out: number[] = [];
      for (const d of readdirSync("/proc")) {
        if (!/^\d+$/.test(d)) continue;
        try {
          if (statSync(`/proc/${d}`).uid !== uid) continue;
          if (readFileSync(`/proc/${d}/comm`, "utf8").trim() === name) out.push(Number(d));
        } catch {
          // gone already
        }
      }
      return out;
    },
    alive: (pid) => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    },
    now: () => Date.now(),
    uptimeMs: () => uptime() * 1000,
  };
}

interface SeatSession {
  id: string;
  /** When it opened (ms since the epoch). */
  since: number;
}

export class DesktopService {
  constructor(private readonly d: DesktopDeps = realDeps()) {}

  private get dir(): string {
    return join(this.d.runtimeDir, "ekatva-desktop");
  }

  /** The wrapper's pid, when this session was started by a phone login and it still runs. */
  private wrapper(): number | null {
    try {
      const pid = Number(readFileSync(join(this.dir, "wrapper"), "utf8").trim());
      return Number.isInteger(pid) && pid > 1 && this.d.alive(pid) ? pid : null;
    } catch {
      return null;
    }
  }

  /** This user's logind session at the seat (the console), if any. */
  async seatSession(): Promise<SeatSession | null> {
    let list: { session: string; uid: number; seat?: string; class?: string }[];
    try {
      list = JSON.parse(await this.d.run("loginctl", ["list-sessions", "--json=short"]));
    } catch {
      return null;
    }
    const mine = list.find(
      (s) => s.uid === this.d.uid && s.seat === "seat0" && (s.class ?? "user") === "user",
    );
    if (!mine) return null;
    try {
      // When it opened, in µs since boot (show-session's wall-clock form is for people).
      const out = await this.d.run("loginctl", [
        "show-session",
        mine.session,
        "-p",
        "TimestampMonotonic",
        "--value",
      ]);
      const mono = Number(out.trim()) / 1000;
      const now = this.d.now();
      return {
        id: mine.session,
        since: mono > 0 ? Math.round(now - (this.d.uptimeMs() - mono)) : now,
      };
    } catch {
      return { id: mine.session, since: this.d.now() };
    }
  }

  /** Does a compositor answer on one of the runtime dir's wayland-N sockets? */
  private async compositor(): Promise<boolean> {
    let names: string[];
    try {
      names = readdirSync(this.d.runtimeDir);
    } catch {
      return false;
    }
    for (const n of names) {
      if (!/^wayland-\d+$/.test(n)) continue;
      if (await this.d.answers(join(this.d.runtimeDir, n))) return true;
    }
    return false;
  }

  /** The last lines sway (and the wrapper) wrote this boot: why it didn't start. */
  private async log(): Promise<string[]> {
    try {
      const out = await this.d.run("journalctl", [
        "-b",
        `_UID=${this.d.uid}`,
        "-t",
        "sway",
        "-t",
        "ekatva-session",
        "-n",
        "8",
        "-o",
        "cat",
        "--no-pager",
      ]);
      return out
        .split("\n")
        .map((l) => l.trimEnd())
        .filter(Boolean)
        .map((l) => (l.length > 200 ? `${l.slice(0, 199)}…` : l));
    } catch {
      return [];
    }
  }

  async status(): Promise<Desktop> {
    if (await this.compositor()) return { state: "up", since: null, canRestart: false, log: [] };
    const seat = await this.seatSession();
    if (!seat) return { state: "none", since: null, canRestart: false, log: [] };
    return {
      state: "starting",
      since: seat.since,
      canRestart: this.wrapper() !== null,
      log: this.d.now() - seat.since > 30_000 ? await this.log() : [],
    };
  }

  /**
   * Starts the desktop again: the wrapper is told to (a file), then the stuck
   * sway is stopped; the wrapper starts it in the same seat session.
   */
  async start(): Promise<Done<null>> {
    if (await this.compositor()) return { value: null, summary: "The desktop is already up" };
    const wrapper = this.wrapper();
    if (wrapper === null)
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "This session wasn't started from the phone: log out and log in again",
      });
    writeFileSync(join(this.dir, "again"), "");
    const sways = this.d.pids("sway");
    for (const pid of sways) this.d.kill(pid, "SIGTERM");
    // A sway stuck in the kernel may not hear SIGTERM.
    setTimeout(() => {
      for (const pid of sways) if (this.d.alive(pid)) this.d.kill(pid, "SIGKILL");
    }, 4000).unref();
    return {
      value: null,
      summary: sways.length ? "Starting the desktop again" : "Starting the desktop",
    };
  }

  /** Ends the seat session: the laptop goes back to its login screen. */
  async logout(): Promise<Done<null>> {
    const seat = await this.seatSession();
    if (!seat)
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Nobody is logged in at the laptop",
      });
    // A moment later, so the answer reaches the phone first.
    setTimeout(() => {
      void this.d.run("loginctl", ["terminate-session", seat.id]).catch(() => undefined);
    }, 600).unref();
    return { value: null, summary: "Logged out of the laptop" };
  }
}
