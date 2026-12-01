/**
 * Apps the laptop installs on this phone (APKs: a build an agent just made).
 * Two steps (2026-12-01): the phone downloads the build from the laptop's app
 * shelf into its own cache (never Download), its progress shown, then reads it
 * (its package, version, signing key), checks it and installs it through
 * Android's PackageInstaller (core of it in Installer.kt):
 *
 * - a new app: Android asks you on the phone (its own dialog; nothing
 *   installs without your tap);
 * - an update of an app ekatva installed: no question (Android 12+ lets the
 *   installer of record update its own apps);
 * - never a downgrade, never an APK signed by another key than the one on
 *   the phone (Android would refuse too; this says why first);
 * - uninstalling: Android asks you.
 *
 * What ekatva installed is kept (`packages` in the phone's store): its name,
 * version, key, who sent it and when, and whether it's still there.
 */
import {
  type ApkInfo,
  type AppLogs,
  type Done,
  type InstallOutcome,
  PACKAGE_MAX,
  type PhonePackage,
  PIECE,
  type ShelfItem,
} from "@ekatva/protocol";
import type { Fs } from "./files";

/** What Android does (Installer.kt). */
export interface PackageHost {
  /** Where APKs wait to be installed (the app's cache). */
  dir(): Promise<string>;
  /** Reads an APK without installing it. */
  apkInfo(path: string): Promise<Omit<ApkInfo, "size">>;
  /** The installed app of that name, if any (its version and signing key). */
  installed(
    pkg: string,
  ): Promise<{ versionName: string; versionCode: number; cert: string } | null>;
  /** Installs; resolves once done, or once you answered Android's dialog. */
  install(path: string): Promise<{ ok: boolean; cancelled: boolean; message: string }>;
  /** Android asks you; resolves with your answer. */
  uninstall(pkg: string): Promise<{ ok: boolean; cancelled: boolean; message: string }>;
  open(pkg: string): Promise<void>;
  notify(title: string, text: string): void;
  /** This app's own package name. */
  self: string;
  /**
   * An app's log lines (logcat, by its user id): the latest `lines`, or only
   * its crashes; `complete` false when READ_LOGS isn't granted (then Android
   * shows only this app's own lines).
   */
  logs(pkg: string, lines: number, crashes: boolean): Promise<{ text: string; complete: boolean }>;
}

/** The one-time grant that lets ekatva read other apps' logs (USB, adb). */
export const READ_LOGS_GRANT = (self: string) =>
  `adb shell pm grant ${self} android.permission.READ_LOGS`;

export interface KV {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

/** Reads a piece of a build on the laptop's shelf (the link). */
export type ShelfReader = (
  id: string,
  offset: number,
  length: number,
) => Promise<{ data: string; eof: boolean }>;

/** One install, as the phone shows it: downloading (with how far), installing, then how it ended. */
export interface InstallJob {
  id: string;
  label: string;
  versionName: string;
  from: string;
  size: number;
  got: number;
  stage: "downloading" | "installing" | "done" | "failed";
  outcome: InstallOutcome["outcome"] | null;
  message: string | null;
  at: number;
}

const KEY = "packages";
/** How long an install waits for your answer in Android's dialog. */
const INSTALL_WAIT_MS = 10 * 60_000;
/** A finished install stays on screen this long. */
const SHOWN_MS = 8_000;

const b64Length = (b64: string) => {
  const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
};

export class PhonePackages {
  private jobs = new Map<string, InstallJob>();
  private subs = new Set<(jobs: InstallJob[]) => void>();

  constructor(
    private readonly fs: Fs,
    private readonly kv: KV,
    private readonly host: PackageHost,
    /** The laptop's shelf, through the link (null while not connected). */
    private readonly shelf: () => ShelfReader | null = () => null,
    private readonly now: () => number = Date.now,
  ) {}

  /** Installs going on (and just ended), for the screen: called at once and on every change. */
  watch(cb: (jobs: InstallJob[]) => void): () => void {
    this.subs.add(cb);
    cb(this.current());
    return () => this.subs.delete(cb);
  }

  private current(): InstallJob[] {
    return [...this.jobs.values()].sort((a, b) => a.at - b.at);
  }

  private set(id: string, change: Partial<InstallJob>): void {
    const j = this.jobs.get(id);
    if (!j) return;
    Object.assign(j, change);
    const list = this.current();
    for (const cb of this.subs) cb(list);
  }

  /** Takes a finished job's card away a moment later (not a newer job of the same id). */
  private end(id: string): void {
    const job = this.jobs.get(id);
    setTimeout(() => {
      if (this.jobs.get(id) !== job) return;
      this.jobs.delete(id);
      const list = this.current();
      for (const cb of this.subs) cb(list);
    }, SHOWN_MS);
  }

  private async kept(): Promise<PhonePackage[]> {
    try {
      const raw = await this.kv.get(KEY);
      const v = raw ? (JSON.parse(raw) as PhonePackage[]) : [];
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  }

  private async keep(list: PhonePackage[]): Promise<void> {
    await this.kv.set(KEY, JSON.stringify(list));
  }

  /** What ekatva installed, newest first, each checked against the phone now. */
  async list(): Promise<PhonePackage[]> {
    const list = await this.kept();
    const out: PhonePackage[] = [];
    for (const p of list) {
      const now = await this.host.installed(p.package).catch(() => null);
      out.push(
        now
          ? { ...p, present: true, versionName: now.versionName, versionCode: now.versionCode }
          : { ...p, present: false },
      );
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  /** Downloads a build from the laptop's shelf, then installs it. */
  async fetch(item: ShelfItem, from: string): Promise<Done<InstallOutcome>> {
    if (item.size > PACKAGE_MAX) throw new Error("too big for an app");
    const read = this.shelf();
    if (!read) throw new Error("the laptop isn't connected");
    if (
      [...this.jobs.values()].some(
        (j) => j.id === item.id && (j.stage === "downloading" || j.stage === "installing"),
      )
    )
      throw new Error(`${item.label} ${item.versionName} is already on its way`);
    this.jobs.set(item.id, {
      id: item.id,
      label: item.label,
      versionName: item.versionName,
      from,
      size: item.size,
      got: 0,
      stage: "downloading",
      outcome: null,
      message: null,
      at: this.now(),
    });
    this.set(item.id, {});
    // Out of the app, a notification says it's coming (in it, the card shows how far).
    this.host.notify(
      `Downloading ${item.label} ${item.versionName}`,
      `From the laptop, for ${from}`,
    );
    const dir = await this.host.dir();
    await this.fs.mkdir(dir).catch(() => undefined);
    const path = `${dir}/${item.package}-${item.versionCode}.apk`;
    try {
      // 1. Download, piece by piece, its progress on the screen.
      await this.fs.write(path, "");
      let got = 0;
      for (let eof = false; !eof; ) {
        const r = await read(item.id, got, PIECE);
        await this.fs.append(path, r.data);
        got += b64Length(r.data);
        eof = r.eof || got >= item.size;
        this.set(item.id, { got });
      }
      if (got !== item.size) throw new Error(`downloaded ${got} of ${item.size} bytes: try again`);
      // 2. Install it, if it's the very build the laptop offered (its hash).
      this.set(item.id, { stage: "installing" });
      const info = await this.host.apkInfo(path);
      const sha = (info as { sha256?: string }).sha256;
      if (sha && item.sha256 && sha !== item.sha256)
        throw new Error(
          "the download doesn't match the build on the laptop (rebuilt meanwhile?): try again",
        );
      const apk: ApkInfo = { ...info, size: item.size };
      // Android's dialog swiped away without an answer never says so: after
      // 10 minutes it's given up, so the job ends and can be tried again.
      let timer: ReturnType<typeof setTimeout> | undefined;
      const done = await Promise.race([
        this.installFile(path, apk, from),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () =>
              reject(new Error("no answer to Android's install dialog in 10 minutes: try again")),
            INSTALL_WAIT_MS,
          );
        }),
      ]).finally(() => clearTimeout(timer));
      this.set(item.id, {
        stage: ["installed", "updated", "reinstalled"].includes(done.value.outcome)
          ? "done"
          : "failed",
        outcome: done.value.outcome,
        message: done.value.message,
      });
      return done;
    } catch (e) {
      this.set(item.id, { stage: "failed", outcome: "failed", message: (e as Error).message });
      throw e;
    } finally {
      await this.fs.remove(path).catch(() => undefined);
      this.end(item.id);
    }
  }

  /** The checks, then Android's PackageInstaller; keeps track of what it installed. */
  private async installFile(
    path: string,
    apk: ApkInfo,
    from: string,
  ): Promise<Done<InstallOutcome>> {
    const out = (
      outcome: InstallOutcome["outcome"],
      message: string | null,
      summary: string,
    ): Done<InstallOutcome> => ({
      value: {
        outcome,
        package: apk.package,
        label: apk.label,
        versionName: apk.versionName,
        message,
      },
      summary,
    });
    const before = await this.host.installed(apk.package);
    if (before?.cert && apk.cert && before.cert !== apk.cert)
      return out(
        "refused",
        `${apk.label} on the phone is signed by another key: uninstall it first (its data goes with it)`,
        `Didn't install ${apk.label}: signed by another key`,
      );
    if (before && apk.versionCode < before.versionCode)
      return out(
        "refused",
        `the phone has a newer ${apk.label} (${before.versionName}): Android doesn't go back a version`,
        `Didn't install ${apk.label} ${apk.versionName}: the phone has ${before.versionName}`,
      );
    const done = await this.host.install(path);
    if (!done.ok)
      return done.cancelled
        ? out("cancelled", "you said no on the phone", `${apk.label}: you didn't install it`)
        : out(
            "failed",
            done.message || "Android didn't install it",
            `Couldn't install ${apk.label}`,
          );
    const outcome: InstallOutcome["outcome"] = !before
      ? "installed"
      : apk.versionCode > before.versionCode
        ? "updated"
        : "reinstalled";
    const at = this.now();
    const list = await this.kept();
    const was = list.find((p) => p.package === apk.package);
    const entry: PhonePackage = {
      package: apk.package,
      label: apk.label,
      versionName: apk.versionName,
      versionCode: apk.versionCode,
      cert: apk.cert,
      from,
      installedAt: was?.installedAt ?? at,
      updatedAt: at,
      present: true,
    };
    await this.keep([entry, ...list.filter((p) => p.package !== apk.package)]);
    const verb =
      outcome === "installed" ? "Installed" : outcome === "updated" ? "Updated" : "Reinstalled";
    this.host.notify(`${verb} ${apk.label}`, `${apk.versionName}, from ${from}`);
    return out(outcome, null, `${verb} ${apk.label} ${apk.versionName} on the phone`);
  }

  async uninstall(pkg: string, _from: string): Promise<Done<InstallOutcome>> {
    const list = await this.kept();
    const p = list.find((x) => x.package === pkg);
    if (!p) throw new Error(`${pkg} wasn't installed through ekatva: uninstall it on the phone`);
    const r = await this.host.uninstall(pkg);
    const value = (outcome: InstallOutcome["outcome"], message: string | null): InstallOutcome => ({
      outcome,
      package: pkg,
      label: p.label,
      versionName: p.versionName,
      message,
    });
    if (!r.ok)
      return r.cancelled
        ? { value: value("cancelled", "you said no on the phone"), summary: `${p.label}: kept` }
        : { value: value("failed", r.message), summary: `Couldn't uninstall ${p.label}` };
    await this.keep(list.filter((x) => x.package !== pkg));
    return { value: value("uninstalled", null), summary: `Uninstalled ${p.label}` };
  }

  async open(pkg: string): Promise<Done<null>> {
    await this.host.open(pkg);
    return { value: null, summary: `Opened ${pkg} on the phone` };
  }

  /** Its logs: only an app ekatva installed, or ekatva itself (other apps' logs stay theirs). */
  async logs(pkg: string, lines: number, crashes: boolean): Promise<AppLogs> {
    const mine = pkg === this.host.self || (await this.kept()).some((p) => p.package === pkg);
    if (!mine)
      throw new Error(`${pkg} wasn't installed through ekatva: its logs stay on the phone`);
    const r = await this.host.logs(pkg, Math.max(1, Math.min(5000, lines)), crashes);
    const text = r.text.replace(/\s+$/, "");
    return {
      package: pkg,
      text,
      lines: text ? text.split("\n").length : 0,
      complete: r.complete || pkg === this.host.self,
      hint:
        r.complete || pkg === this.host.self
          ? null
          : `Android shows ekatva only its own log lines until you allow it once, with the phone on USB: ${READ_LOGS_GRANT(this.host.self)}`,
    };
  }

  /** Forgets one ekatva no longer has (uninstalled some other way). */
  async forget(pkg: string): Promise<void> {
    await this.keep((await this.kept()).filter((x) => x.package !== pkg));
  }
}
