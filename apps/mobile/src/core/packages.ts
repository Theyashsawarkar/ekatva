/**
 * Apps the laptop installs on this phone (APKs: a build an agent just made).
 * The APK comes in pieces into the app's own cache (never Download), is read
 * first (its package, version, signing key), checked, then installed through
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

interface Incoming {
  path: string;
  name: string;
  size: number;
  got: number;
  at: number;
}

const KEY = "packages";
const STALL_MS = 2 * 60_000;
/** Received APKs not installed within this long are deleted. */
const KEEP_MS = 30 * 60_000;

const b64Length = (b64: string) => {
  const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
};

const randomId = () => {
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
};

export class PhonePackages {
  private incoming = new Map<string, Incoming>();
  /** Received and read, waiting to be installed: ref → where and what. */
  private ready = new Map<string, { path: string; apk: ApkInfo; at: number }>();

  constructor(
    private readonly fs: Fs,
    private readonly kv: KV,
    private readonly host: PackageHost,
    private readonly now: () => number = Date.now,
  ) {}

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

  async begin(name: string, size: number, _from: string): Promise<{ id: string }> {
    if (size > PACKAGE_MAX) throw new Error("too big for an app");
    if (!/\.apk$/i.test(name)) throw new Error("only an .apk installs");
    await this.prune();
    const dir = await this.host.dir();
    await this.fs.mkdir(dir).catch(() => undefined);
    const id = randomId();
    const path = `${dir}/${id}.apk`;
    await this.fs.write(path, "");
    this.incoming.set(id, { path, name, size, got: 0, at: this.now() });
    return { id };
  }

  async put(id: string, data: string): Promise<void> {
    const inc = this.incoming.get(id);
    if (!inc) throw new Error("no such transfer (it timed out?)");
    const n = b64Length(data);
    if (inc.got + n > inc.size) {
      this.incoming.delete(id);
      await this.fs.remove(inc.path).catch(() => undefined);
      throw new Error("more data than announced");
    }
    await this.fs.append(inc.path, data);
    inc.got += n;
    inc.at = this.now();
  }

  async finish(id: string): Promise<{ ref: string; apk: ApkInfo }> {
    const inc = this.incoming.get(id);
    if (!inc) throw new Error("no such transfer (it timed out?)");
    this.incoming.delete(id);
    if (inc.got !== inc.size) {
      await this.fs.remove(inc.path).catch(() => undefined);
      throw new Error(`incomplete: ${inc.got} of ${inc.size} bytes`);
    }
    let info: Omit<ApkInfo, "size">;
    try {
      info = await this.host.apkInfo(inc.path);
    } catch (e) {
      await this.fs.remove(inc.path).catch(() => undefined);
      throw new Error(`${inc.name} isn't an app Android can read: ${(e as Error).message}`);
    }
    const apk: ApkInfo = { ...info, size: inc.size };
    this.ready.set(id, { path: inc.path, apk, at: this.now() });
    return { ref: id, apk };
  }

  async install(ref: string, from: string): Promise<Done<InstallOutcome>> {
    const r = this.ready.get(ref);
    if (!r) throw new Error("that APK isn't here any more: send it again");
    this.ready.delete(ref);
    const { apk } = r;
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
    try {
      const before = await this.host.installed(apk.package);
      if (before && before.cert && apk.cert && before.cert !== apk.cert)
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
      const done = await this.host.install(r.path);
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
    } finally {
      await this.fs.remove(r.path).catch(() => undefined);
    }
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

  /** Transfers gone quiet, and APKs never installed: deleted. */
  private async prune(): Promise<void> {
    const t = this.now();
    for (const [id, inc] of this.incoming)
      if (t - inc.at > STALL_MS) {
        this.incoming.delete(id);
        await this.fs.remove(inc.path).catch(() => undefined);
      }
    for (const [ref, r] of this.ready)
      if (t - r.at > KEEP_MS) {
        this.ready.delete(ref);
        await this.fs.remove(r.path).catch(() => undefined);
      }
  }
}
