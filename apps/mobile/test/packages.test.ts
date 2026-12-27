import type { ShelfItem } from "@ekatva/protocol";
import { describe, expect, it } from "vitest";
import { type InstallJob, type PackageHost, PhonePackages } from "../src/core/packages";
import { MemFs } from "./memfs";

/** A pretend Android: made-up apps, a dialog you answer with `answer`. */
function fake(opts: { answer?: "yes" | "no"; damaged?: number; progress?: boolean } = {}) {
  let damaged = opts.damaged ?? 0;
  const notes: string[] = [];
  const fs = new MemFs();
  const store = new Map<string, string>();
  const kv = {
    get: async (k: string) => store.get(k) ?? null,
    set: async (k: string, v: string) => void store.set(k, v),
  };
  const phone = new Map<string, { versionName: string; versionCode: number; cert: string }>();
  let apk = {
    package: "dev.example.notes",
    label: "Notes",
    versionName: "1.0",
    versionCode: 1,
    cert: "aa",
  };
  const told: string[] = [];
  const host: PackageHost = {
    dir: async () => "/cache/apks",
    apkInfo: async () => {
      if (damaged > 0) {
        damaged--;
        throw new Error("not an APK Android can read");
      }
      return apk;
    },
    installed: async (p) => phone.get(p) ?? null,
    install: async () => {
      if (opts.answer === "no") return { ok: false, cancelled: true, message: "" };
      phone.set(apk.package, {
        versionName: apk.versionName,
        versionCode: apk.versionCode,
        cert: apk.cert,
      });
      return { ok: true, cancelled: false, message: "" };
    },
    uninstall: async (p) => {
      if (opts.answer === "no") return { ok: false, cancelled: true, message: "" };
      phone.delete(p);
      return { ok: true, cancelled: false, message: "" };
    },
    open: async () => undefined,
    notify: (t) => void told.push(t),
    ...(opts.progress
      ? {
          progress: (
            _k: string,
            title: string,
            text: string,
            max: number,
            now: number,
            ongoing: boolean,
          ) => void notes.push(`${title} | ${text} | ${ongoing ? `${now}/${max}` : "end"}`),
        }
      : {}),
    self: "io.example.ekatva",
    logs: async (p, n, crashes) => ({
      text: `${crashes ? "F crash" : "D hello"} ${p} ${n}\n`,
      complete: false,
    }),
  };
  // The laptop's shelf: one build of 7 bytes, read 3 at a time ("abcdefg").
  const bytes = "abcdefg";
  let connected = true;
  let drops = 0;
  let clock = 1000;
  const reads: number[] = [];
  const shelf = () =>
    connected
      ? async (_id: string, offset: number, length: number) => {
          reads.push(offset);
          if (drops > 0) {
            drops--;
            throw new Error("Unknown error");
          }
          const part = bytes.slice(offset, offset + Math.min(length, 3));
          return { data: btoa(part), eof: offset + part.length >= bytes.length };
        }
      : null;
  const pk = new PhonePackages(
    fs,
    kv,
    host,
    shelf,
    () => clock,
    async (ms) => {
      clock += ms;
    },
  );
  const item = (): ShelfItem => ({
    id: `${apk.package}@${apk.versionCode}`,
    package: apk.package,
    label: apk.label,
    versionName: apk.versionName,
    versionCode: apk.versionCode,
    size: bytes.length,
    sha256: "",
    from: "Claude Code",
    at: 1,
  });
  const send = (from = "laptop") => pk.fetch(item(), from);
  return {
    pk,
    notes,
    item,
    fs,
    phone,
    told,
    send,
    reads,
    offline: () => {
      connected = false;
    },
    drop: (n: number) => {
      drops = n;
    },
    set: (a: Partial<typeof apk>) => {
      apk = { ...apk, ...a };
    },
  };
}

describe("apps from the laptop's shelf", () => {
  it("downloads the build (its progress shown), installs it, keeps track of it, and deletes the copy", async () => {
    const f = fake();
    const seen: InstallJob[][] = [];
    f.pk.watch((jobs) => seen.push(jobs.map((j) => ({ ...j }))));
    const done = await f.send("Claude Code (via the laptop)");
    expect(done.value.outcome).toBe("installed");
    expect(done.summary).toBe("Installed Notes 1.0 on the phone");
    expect(f.reads).toEqual([0, 3, 6]);
    const stages = seen.flat().map((j) => `${j.stage}:${j.got}`);
    expect(stages).toContain("downloading:3");
    expect(stages).toContain("downloading:7");
    expect(stages).toContain("installing:7");
    expect(stages.at(-1)).toBe("done:7");
    expect(f.told).toEqual(["Downloading Notes 1.0", "Installed Notes"]);
    expect([...f.fs.files.keys()].filter((p) => p.endsWith(".apk"))).toEqual([]);
    expect(await f.pk.list()).toMatchObject([
      { package: "dev.example.notes", from: "Claude Code (via the laptop)", present: true },
    ]);
  });

  it("updates, and refuses a downgrade or another signing key", async () => {
    const f = fake();
    await f.send();
    f.set({ versionName: "1.1", versionCode: 2 });
    expect((await f.send()).value.outcome).toBe("updated");
    f.set({ versionName: "0.9", versionCode: 0 });
    const down = await f.send();
    expect(down.value).toMatchObject({ outcome: "refused" });
    expect(down.value.message).toMatch(/newer Notes \(1\.1\)/);
    f.set({ versionName: "1.2", versionCode: 3, cert: "bb" });
    const key = await f.send();
    expect(key.value.outcome).toBe("refused");
    expect(key.value.message).toMatch(/another key/);
    expect(f.phone.get("dev.example.notes")?.versionName).toBe("1.1");
  });

  it("says when you said no, and when the laptop isn't there", async () => {
    const f = fake({ answer: "no" });
    expect((await f.send()).value.outcome).toBe("cancelled");
    f.offline();
    await expect(f.send()).rejects.toThrow(/isn't connected/);
  });

  it("uninstalls only what it installed, and notices one removed some other way", async () => {
    const f = fake();
    await f.send();
    await expect(f.pk.uninstall("com.other.app", "laptop")).rejects.toThrow(
      /wasn't installed through ekatva/,
    );
    f.phone.delete("dev.example.notes");
    expect((await f.pk.list())[0]?.present).toBe(false);
    f.phone.set("dev.example.notes", { versionName: "1.0", versionCode: 1, cert: "aa" });
    const gone = await f.pk.uninstall("dev.example.notes", "laptop");
    expect(gone.value.outcome).toBe("uninstalled");
    expect(await f.pk.list()).toEqual([]);
  });
});

describe("an app's logs, for an agent fixing it", () => {
  it("gives the logs of an app it installed, says how to see them whole, and keeps others' private", async () => {
    const f = fake();
    await f.send();
    const got = await f.pk.logs("dev.example.notes", 200, false);
    expect(got).toMatchObject({
      package: "dev.example.notes",
      text: "D hello dev.example.notes 200",
      lines: 1,
      complete: false,
    });
    expect(got.hint).toMatch(
      /adb shell pm grant io\.example\.ekatva android\.permission\.READ_LOGS/,
    );
    expect((await f.pk.logs("dev.example.notes", 9999, true)).text).toBe(
      "F crash dev.example.notes 5000",
    );
    expect((await f.pk.logs("io.example.ekatva", 10, false)).complete).toBe(true);
    await expect(f.pk.logs("com.bank.app", 10, false)).rejects.toThrow(/stay on the phone/);
  });
});

describe("every app sent gets installed", () => {
  it("downloads again when the copy arrives damaged, and gives up after three tries", async () => {
    const f = fake({ damaged: 2 });
    const done = await f.send();
    expect(done.value.outcome).toBe("installed");
    expect(f.reads).toEqual([0, 3, 6, 0, 3, 6, 0, 3, 6]);
    const g = fake({ damaged: 3 });
    await expect(g.send()).rejects.toThrow(/arrived damaged/);
    expect(g.phone.size).toBe(0);
  });

  it("waits for the laptop when the link drops mid-download, and goes on from the same byte", async () => {
    const t = fake();
    t.drop(2);
    const done = await t.send();
    expect(done.value.outcome).toBe("installed");
    // the first piece failed twice, then was asked again from 0; the rest followed
    expect(t.reads).toEqual([0, 0, 0, 3, 6]);
  });

  it("gives up after two minutes without the laptop, saying so", async () => {
    const t = fake();
    t.drop(1000);
    await expect(t.send()).rejects.toThrow("the laptop stopped answering for two minutes");
  });

  it("installs one at a time, in the order sent; the rest wait", async () => {
    const f = fake();
    const order: string[] = [];
    f.pk.watch((jobs) => order.push(jobs.map((j) => `${j.versionName}:${j.stage}`).join(",")));
    const a = f.send();
    f.set({ versionName: "1.1", versionCode: 2 });
    const b = f.pk.fetch(f.item(), "laptop");
    expect(order.at(-1)).toBe("1.0:downloading,1.1:queued");
    // (the fake has one APK, so both install 1.1: what matters is the order and that both go in)
    expect((await a).value.outcome).toBe("installed");
    expect((await b).value.outcome).toBe("reinstalled");
    expect(order.some((o) => o === "1.0:done,1.1:downloading")).toBe(true);
    expect(f.phone.get("dev.example.notes")?.versionName).toBe("1.1");
    await expect(f.pk.fetch(f.item(), "laptop")).resolves.toBeTruthy();
  });

  it("keeps a failed install listed until it's tried again or dismissed", async () => {
    const f = fake({ damaged: 3 });
    let jobs: InstallJob[] = [];
    f.pk.watch((j) => {
      jobs = j;
    });
    await expect(f.send()).rejects.toThrow();
    expect(jobs.map((j) => j.stage)).toEqual(["failed"]);
    f.pk.acknowledge();
    expect(jobs[0]?.seen).toBe(true);
    expect((await f.pk.retry(jobs[0]!.id)).value.outcome).toBe("installed");
    expect(jobs[0]?.stage).toBe("done");
    f.pk.dismiss(jobs[0]!.id);
    expect(jobs).toEqual([]);
  });

  it("installs again from the kept download when the install failed: no second download", async () => {
    const opts: { answer: "yes" | "no" } = { answer: "no" };
    const f = fake(opts);
    let jobs: InstallJob[] = [];
    f.pk.watch((j) => {
      jobs = j;
    });
    expect((await f.send()).value.outcome).toBe("cancelled");
    expect(jobs[0]).toMatchObject({ stage: "failed", failedAt: "install" });
    // The checked download waits on the phone for Install again.
    expect(await f.fs.stat("/cache/apks/dev.example.notes-1.apk")).toBeTruthy();
    opts.answer = "yes";
    expect((await f.pk.retry(jobs[0]!.id)).value.outcome).toBe("installed");
    expect(f.reads).toEqual([0, 3, 6]);
    expect(jobs[0]?.stage).toBe("done");
    // Installed: the copy goes.
    expect(await f.fs.stat("/cache/apks/dev.example.notes-1.apk")).toBeNull();
  });

  it("downloads again only when the kept download is gone or damaged", async () => {
    const opts: { answer: "yes" | "no" } = { answer: "no" };
    const f = fake(opts);
    let jobs: InstallJob[] = [];
    f.pk.watch((j) => {
      jobs = j;
    });
    await f.send();
    await f.fs.remove("/cache/apks/dev.example.notes-1.apk");
    opts.answer = "yes";
    expect((await f.pk.retry(jobs[0]!.id)).value.outcome).toBe("installed");
    expect(f.reads).toEqual([0, 3, 6, 0, 3, 6]);
  });

  it("says an update is an update, and dismissing a failed one deletes its download", async () => {
    const opts: { answer: "yes" | "no"; progress: boolean } = { answer: "yes", progress: true };
    const f = fake(opts);
    await f.send();
    f.set({ versionName: "1.1", versionCode: 2 });
    opts.answer = "no";
    let jobs: InstallJob[] = [];
    f.pk.watch((j) => {
      jobs = j;
    });
    await f.send();
    expect(f.notes).toContain("Updating Notes 1.1 | Android may ask you | 0/0");
    const failed = jobs.find((j) => j.stage === "failed");
    expect(failed).toMatchObject({ failedAt: "install", update: true });
    f.pk.dismiss(failed!.id);
    expect(await f.fs.stat("/cache/apks/dev.example.notes-2.apk")).toBeNull();
  });

  it("a download that failed is downloaded again on Try again", async () => {
    const f = fake({ damaged: 3 });
    let jobs: InstallJob[] = [];
    f.pk.watch((j) => {
      jobs = j;
    });
    await expect(f.send()).rejects.toThrow();
    expect(jobs[0]).toMatchObject({ stage: "failed", failedAt: "download" });
    await f.pk.retry(jobs[0]!.id);
    expect(f.reads.length).toBe(12);
  });

  it("shows its progress in one notification, updated in place, then how it ended", async () => {
    const f = fake({ progress: true });
    await f.send("Claude Code");
    expect(f.notes[0]).toBe("Downloading Notes 1.0 | 0.0 of 0.0 MB · 0% | 0/100");
    expect(f.notes).toContain("Installing Notes 1.0 | Android may ask you | 0/0");
    expect(f.notes.at(-1)).toBe("Installed Notes 1.0 | From Claude Code | end");
    expect(f.told).toEqual([]);
  });
});
