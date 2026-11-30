import { describe, expect, it } from "vitest";
import { AccountsService, type VeshaHost } from "../src/services/accounts.js";

/** A pretend vesha with made-up accounts: records each command, changes its state. */
function fake(opts: { oldVesha?: boolean } = {}) {
  const calls: string[] = [];
  const st = {
    auto: true,
    accounts: [
      { name: "personal", plan: "Pro", active: true, paused: false, five: 37, week: 42 },
      { name: "work", plan: "Team", active: false, paused: true, five: 12, week: 63 },
    ],
  };
  const host: VeshaHost = {
    now: () => 5000,
    vesha: async (args) => {
      calls.push(args.join(" "));
      const [cmd, name] = args;
      const a = st.accounts.find((x) => x.name === name);
      if (cmd === "list")
        return JSON.stringify(
          st.accounts.map((x) => ({
            name: x.name,
            email: `${x.name}@example.com`,
            org: "Example",
            plan: x.plan,
            active: x.active,
            here: x.active,
            paused: x.paused,
            main: x.name === "personal",
            usage: {
              five_hour: { pct: x.five, resets_at: "2026-11-30T13:30:00+00:00" },
              seven_day: { pct: x.week, resets_at: null },
            },
            error: null,
            next: x.name === "work",
            next_at: null,
          })),
        );
      if (cmd === "auto" && args[1] === "--json") {
        if (opts.oldVesha) throw new Error("unknown option --json");
        return JSON.stringify({ auto: st.auto, switch_at: 95, watcher: true });
      }
      if (cmd === "auto") st.auto = args[1] === "on";
      if (cmd === "map") return JSON.stringify([{ folder: "/home/u/work", account: "work" }]);
      if (cmd === "pause" && a) a.paused = true;
      if (cmd === "resume" && a) a.paused = false;
      if (cmd === "switch" && a) for (const x of st.accounts) x.active = x === a;
      return "";
    },
  };
  return { host, calls, st };
}

describe("Claude accounts through vesha", () => {
  it("reads the accounts, their limits, the auto switch and the folder rules, without emails", async () => {
    const f = fake();
    const got = await new AccountsService(f.host).get();
    expect(got.accounts[0]).toEqual({
      name: "personal",
      plan: "Pro",
      active: true,
      paused: false,
      main: true,
      fiveHour: { pct: 37, resetsAt: Date.parse("2026-11-30T13:30:00Z") },
      week: { pct: 42, resetsAt: null },
      error: null,
      next: false,
      nextAt: null,
    });
    expect(got.accounts[1]?.next).toBe(true);
    expect(JSON.stringify(got)).not.toContain("example.com");
    expect(got).toMatchObject({ auto: true, switchAt: 95, watcher: true, at: 5000 });
    expect(got.folders).toEqual([{ folder: "/home/u/work", account: "work" }]);
  });

  it("switches to a paused account by resuming it first, and undoes both", async () => {
    const f = fake();
    const s = new AccountsService(f.host);
    const done = await s.use("work");
    expect(f.calls).toContain("resume work");
    expect(f.calls).toContain("switch work -y");
    expect(done.summary).toBe("Resumed work and switched Claude to work");
    expect(done.value.accounts.find((a) => a.active)?.name).toBe("work");
    expect(done.undo).toEqual({ kind: "accounts.use", data: { name: "personal", pause: "work" } });
    await s.undo("accounts.use", done.undo?.data as Record<string, unknown>);
    expect(f.st.accounts.find((a) => a.active)?.name).toBe("personal");
    expect(f.st.accounts.find((a) => a.name === "work")?.paused).toBe(true);
  });

  it("pauses, resumes and turns auto-switch off, each undoable", async () => {
    const f = fake();
    const s = new AccountsService(f.host);
    const p = await s.pause("personal", true);
    expect(f.st.accounts[0]?.paused).toBe(true);
    expect(p.undo).toEqual({ kind: "accounts.pause", data: { name: "personal", paused: false } });
    const a = await s.auto(false);
    expect(f.st.auto).toBe(false);
    expect(a.value.auto).toBe(false);
    await s.undo("accounts.auto", a.undo?.data as Record<string, unknown>);
    expect(f.st.auto).toBe(true);
    await expect(s.use("nobody")).rejects.toThrow(/no account called nobody/);
  });

  it("works with an older vesha that can't say auto or the folders as JSON", async () => {
    const got = await new AccountsService(fake({ oldVesha: true }).host).get();
    expect(got.auto).toBeNull();
    expect(got.accounts).toHaveLength(2);
  });
});
