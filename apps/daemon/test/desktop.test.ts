import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { type DesktopDeps, DesktopService } from "../src/services/desktop.js";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function setup(o: {
  sessions?: unknown[];
  since?: number;
  answering?: string[];
  sway?: number[];
  wrapper?: number | null;
  now?: number;
}) {
  const runtimeDir = mkdtempSync(join(tmpdir(), "ekatva-desktop-"));
  dirs.push(runtimeDir);
  for (const n of o.answering ?? []) writeFileSync(join(runtimeDir, n), "");
  if (o.wrapper) {
    mkdirSync(join(runtimeDir, "ekatva-desktop"));
    writeFileSync(join(runtimeDir, "ekatva-desktop", "wrapper"), `${o.wrapper}\n`);
  }
  const calls: string[][] = [];
  const killed: [number, string][] = [];
  const deps: DesktopDeps = {
    runtimeDir,
    uid: 1000,
    run: async (cmd, args) => {
      calls.push([cmd, ...args]);
      if (args[0] === "list-sessions") return JSON.stringify(o.sessions ?? []);
      if (args[0] === "show-session") return `${(o.since ?? 1000) * 1_000_000}\n`;
      if (cmd === "journalctl") return "sway: something went wrong\n";
      return "";
    },
    answers: async (path) => (o.answering ?? []).some((n) => path.endsWith(`/${n}`)),
    kill: (pid, sig) => void killed.push([pid, sig]),
    pids: () => o.sway ?? [],
    alive: (pid) => pid === o.wrapper,
    now: () => o.now ?? 1_000_000,
    // Booted at 0 on the fake clock: a session's monotonic time is its wall time.
    uptimeMs: () => o.now ?? 1_000_000,
  };
  return { svc: new DesktopService(deps), calls, killed, runtimeDir };
}

const seat = [{ session: "3", uid: 1000, seat: "seat0", class: "user" }];

describe("desktop", () => {
  it("is up when a compositor answers", async () => {
    const { svc } = setup({ answering: ["wayland-1"], sessions: seat });
    expect((await svc.status()).state).toBe("up");
  });

  it("is starting when logged in at the seat with no compositor, and gives the log once late", async () => {
    const early = setup({ sessions: seat, since: 990, now: 1_000_000 });
    expect(await early.svc.status()).toEqual({
      state: "starting",
      since: 990_000,
      canRestart: false,
      log: [],
    });
    const late = setup({ sessions: seat, since: 900, now: 1_000_000, wrapper: process.pid });
    const s = await late.svc.status();
    expect(s.canRestart).toBe(true);
    expect(s.log).toEqual(["sway: something went wrong"]);
  });

  it("is none with nobody at the seat (ssh only)", async () => {
    const { svc } = setup({ sessions: [{ session: "7", uid: 1000, class: "user" }] });
    expect((await svc.status()).state).toBe("none");
  });

  it("starts the desktop again through the wrapper: asks it, stops sway", async () => {
    const { svc, killed, runtimeDir } = setup({
      sessions: seat,
      sway: [4242],
      wrapper: process.pid,
    });
    const r = await svc.start();
    expect(r.summary).toBe("Starting the desktop again");
    expect(existsSync(join(runtimeDir, "ekatva-desktop", "again"))).toBe(true);
    expect(killed).toEqual([[4242, "SIGTERM"]]);
  });

  it("won't start it without the wrapper (a login typed at the laptop)", async () => {
    const { svc, killed } = setup({ sessions: seat, sway: [4242] });
    await expect(svc.start()).rejects.toThrow(/log out/);
    expect(killed).toEqual([]);
  });
});
