/**
 * Claude accounts, through vesha (github.com/Theyashsawarkar/vesha): the
 * phone sees every account's usage and limits and switches, pauses or
 * resumes one, or turns auto-switching on or off, directly, not through an
 * agent (an agent at its limit can't do it, and when every other account is
 * paused, vesha's own auto-switch can't move on: the phone can).
 *
 * vesha does the work and keeps the state; this only runs its commands
 * (`list --json`, `auto --json`, `map --json`, `switch`, `pause`, `resume`,
 * `auto on|off`) with a short timeout. Emails stay on the laptop: the phone
 * gets each account's name and plan, never its email or organization.
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Account, AccountLimit, Accounts, Done } from "@ekatva/protocol";
import { TRPCError } from "@trpc/server";

export interface VeshaHost {
  /** Runs vesha with these arguments: its stdout, or an error. */
  vesha(args: string[], timeoutMs: number): Promise<string>;
  now(): number;
}

/** vesha where `vesha install` puts it, else on PATH. */
export function findVesha(): string | null {
  const local = join(homedir(), ".local/bin/vesha");
  if (existsSync(local)) return local;
  for (const dir of (process.env.PATH ?? "").split(":"))
    if (dir && existsSync(join(dir, "vesha"))) return join(dir, "vesha");
  return null;
}

export function realVesha(bin: string): VeshaHost {
  return {
    vesha: (args, timeoutMs) =>
      new Promise((resolve, reject) => {
        execFile(
          bin,
          [...args, "--no-color"],
          {
            timeout: timeoutMs,
            maxBuffer: 2 * 1024 * 1024,
            env: { ...process.env, NO_COLOR: "1" },
          },
          (err, out, errOut) => {
            if (err) {
              // vesha's own words for what went wrong (never a token: it prints none).
              const why = String(errOut || err.message)
                .replace(/\s+/g, " ")
                .trim()
                .slice(0, 300);
              reject(new Error(why || `vesha ${args[0]} failed`));
            } else resolve(String(out));
          },
        );
      }),
    now: () => Date.now(),
  };
}

const limit = (v: unknown): AccountLimit | null => {
  if (!v || typeof v !== "object") return null;
  const o = v as { pct?: unknown; resets_at?: unknown };
  const at = typeof o.resets_at === "string" ? Date.parse(o.resets_at) : Number.NaN;
  return {
    pct: typeof o.pct === "number" ? Math.round(o.pct) : null,
    resetsAt: Number.isFinite(at) ? at : null,
  };
};

export class AccountsService {
  constructor(private readonly host: VeshaHost) {}

  async get(fresh = false): Promise<Accounts> {
    const [list, auto, map] = await Promise.all([
      this.host.vesha(["list", "--json", ...(fresh ? ["-r"] : [])], fresh ? 30_000 : 15_000),
      // Older veshas have no --json here: the phone then just doesn't show those.
      this.host.vesha(["auto", "--json"], 10_000).catch(() => ""),
      this.host.vesha(["map", "--json"], 10_000).catch(() => ""),
    ]);
    let raw: unknown;
    try {
      raw = JSON.parse(list);
    } catch {
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "vesha's list wasn't JSON" });
    }
    const accounts: Account[] = (Array.isArray(raw) ? raw : []).slice(0, 32).map((a) => {
      const o = a as Record<string, unknown>;
      const u = (o.usage ?? {}) as Record<string, unknown>;
      return {
        name: String(o.name ?? "").slice(0, 64),
        plan: String(o.plan ?? "").slice(0, 40),
        active: o.active === true,
        paused: o.paused === true,
        main: o.main === true,
        fiveHour: limit(u.five_hour),
        week: limit(u.seven_day),
        error: typeof o.error === "string" ? o.error.slice(0, 200) : null,
        next: o.next === true,
        nextAt:
          typeof o.next_at === "string" && Number.isFinite(Date.parse(o.next_at))
            ? Date.parse(o.next_at)
            : null,
      };
    });
    let a: Record<string, unknown> = {};
    try {
      a = JSON.parse(auto) ?? {};
    } catch {
      // older vesha
    }
    let folders: { folder: string; account: string }[] = [];
    try {
      const m = JSON.parse(map);
      if (Array.isArray(m))
        folders = m.slice(0, 64).map((f) => ({
          folder: String(f.folder ?? "").replace(homedir(), "~"),
          account: String(f.account ?? ""),
        }));
    } catch {
      // older vesha
    }
    return {
      accounts,
      auto: typeof a.auto === "boolean" ? a.auto : null,
      switchAt: typeof a.switch_at === "number" ? a.switch_at : null,
      watcher: typeof a.watcher === "boolean" ? a.watcher : null,
      folders,
      at: this.host.now(),
    };
  }

  private async known(name: string): Promise<{ now: Accounts; acct: Account }> {
    const now = await this.get();
    const acct = now.accounts.find((a) => a.name === name);
    if (!acct) throw new TRPCError({ code: "NOT_FOUND", message: `no account called ${name}` });
    return { now, acct };
  }

  private async act(args: string[]): Promise<void> {
    try {
      await this.host.vesha(args, 20_000);
    } catch (e) {
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: (e as Error).message });
    }
  }

  async use(name: string): Promise<Done<Accounts>> {
    const { now, acct } = await this.known(name);
    const was = now.accounts.find((a) => a.active)?.name ?? null;
    if (acct.paused) await this.act(["resume", name]);
    if (!acct.active) await this.act(["switch", name, "-y"]);
    const after = await this.get();
    return {
      value: after,
      summary: `${acct.paused ? `Resumed ${name} and switched` : "Switched"} Claude to ${name}`,
      ...(was && was !== name
        ? { undo: { kind: "accounts.use", data: { name: was, pause: acct.paused ? name : null } } }
        : {}),
    };
  }

  async pause(name: string, paused: boolean): Promise<Done<Accounts>> {
    const { acct } = await this.known(name);
    if (acct.paused !== paused) await this.act([paused ? "pause" : "resume", name]);
    return {
      value: await this.get(),
      summary: `${paused ? "Paused" : "Resumed"} ${name}`,
      undo: { kind: "accounts.pause", data: { name, paused: !paused } },
    };
  }

  async auto(on: boolean): Promise<Done<Accounts>> {
    await this.act(["auto", on ? "on" : "off"]);
    return {
      value: await this.get(),
      summary: on ? "Turned on Claude's auto-switch" : "Turned off Claude's auto-switch",
      undo: { kind: "accounts.auto", data: { on: !on } },
    };
  }

  /** Undoes one of the above, from the action log. */
  async undo(kind: string, d: Record<string, unknown>): Promise<Done<unknown>> {
    if (kind === "accounts.auto") return this.auto(Boolean(d.on));
    if (kind === "accounts.pause") return this.pause(String(d.name), Boolean(d.paused));
    if (kind === "accounts.use") {
      const done = await this.use(String(d.name));
      if (typeof d.pause === "string") await this.act(["pause", d.pause]);
      return done;
    }
    throw new TRPCError({ code: "BAD_REQUEST", message: `can't undo ${kind}` });
  }
}
