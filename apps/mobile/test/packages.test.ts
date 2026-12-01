import type { ShelfItem } from "@ekatva/protocol";
import { describe, expect, it } from "vitest";
import { type InstallJob, type PackageHost, PhonePackages } from "../src/core/packages";
import { MemFs } from "./memfs";

/** A pretend Android: made-up apps, a dialog you answer with `answer`. */
function fake(opts: { answer?: "yes" | "no" } = {}) {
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
    apkInfo: async () => apk,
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
    self: "io.example.ekatva",
    logs: async (p, n, crashes) => ({
      text: `${crashes ? "F crash" : "D hello"} ${p} ${n}\n`,
      complete: false,
    }),
  };
  // The laptop's shelf: one build of 7 bytes, read 3 at a time ("abcdefg").
  const bytes = "abcdefg";
  let connected = true;
  const reads: number[] = [];
  const shelf = () =>
    connected
      ? async (_id: string, offset: number, length: number) => {
          reads.push(offset);
          const part = bytes.slice(offset, offset + Math.min(length, 3));
          return { data: btoa(part), eof: offset + part.length >= bytes.length };
        }
      : null;
  const pk = new PhonePackages(fs, kv, host, shelf, () => 1000);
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
    fs,
    phone,
    told,
    send,
    reads,
    offline: () => {
      connected = false;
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
