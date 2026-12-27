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
 *
 * Every build sent is installed (2026-12-03): one at a time, in the order
 * sent (the rest wait, "queued"); the download is checked (its size, then
 * that Android can read it and its hash) and fetched again, up to three
 * times, when it arrived damaged; one that still fails stays listed on the
 * Apps page until you dismiss it.
 *
 * Downloading and installing are separate steps (2026-12-14): a checked
 * download is kept until the app is on the phone. When the install fails
 * (you said no in Android's dialog, Android refused, no answer in time),
 * "Install again" installs that same file, after checking it's still whole;
 * only a download that failed is downloaded again.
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
  /** An install's own notification, updated in place (a bar while `ongoing`); without it, `notify` at the start and end. */
  progress?(
    key: string,
    title: string,
    text: string,
    max: number,
    now: number,
    ongoing: boolean,
  ): void;
  progressClose?(key: string): void;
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
  /** The app's package, for its icon. */
  package: string;
  /** Its icon from the laptop's shelf (a data URL), if the laptop read one. */
  icon: string | null;
  label: string;
  versionName: string;
  from: string;
  size: number;
  got: number;
  stage: "queued" | "downloading" | "installing" | "done" | "failed";
  /**
   * Which step a failed job stopped at: the download (Try again downloads it
   * again) or the install (the download is kept: Install again uses it).
   */
  failedAt: "download" | "install" | null;
  /** An update of an app already on the phone (its version on the phone), or a new one. */
  update: boolean;
  /** Which try this is (a damaged download is fetched again). */
  attempt: number;
  /** You've seen how it ended (on the Apps page): the strip leaves it out. */
  seen: boolean;
  outcome: InstallOutcome["outcome"] | null;
  message: string | null;
  at: number;
}

const KEY = "packages";
/** How long an install waits for your answer in Android's dialog. */
const INSTALL_WAIT_MS = 10 * 60_000;
/** A finished install stays on screen this long (a failed one stays until dismissed). */
const SHOWN_MS = 8_000;
/** How long a download waits for the laptop when the link drops. */
const LINK_WAIT_MS = 120_000;
/** Downloads of one build before it's called failed. */
const TRIES = 3;

/** The download arrived damaged: fetched again. */
class Damaged extends Error {}

const b64Length = (b64: string) => {
  const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
};

export class PhonePackages {
  private jobs = new Map<string, InstallJob>();
  /** What each job installs, for Try again. */
  private sent = new Map<string, { item: ShelfItem; from: string }>();
  /** Each job's checked download, kept until it's installed or dismissed. */
  private files = new Map<string, { path: string; apk: ApkInfo }>();
  /** Installs run one at a time, in the order sent. */
  private line: Promise<unknown> = Promise.resolve();
  private subs = new Set<(jobs: InstallJob[]) => void>();

  constructor(
    private readonly fs: Fs,
    private readonly kv: KV,
    private readonly host: PackageHost,
    /** The laptop's shelf, through the link (null while not connected). */
    private readonly shelf: () => ShelfReader | null = () => null,
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<void> = (ms) =>
      new Promise((r) => setTimeout(r, ms)),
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
    if (j) Object.assign(j, change);
    else if (id) return;
    if (j) this.note(j);
    this.publish();
  }

  /** What each install's notification last said, so a download updates it once per percent. */
  private noted = new Map<string, string>();
  /** The install's notification: progress while it downloads, then how it ended. */
  private note(j: InstallJob): void {
    const h = this.host;
    if (!h.progress) return;
    const mb = (n: number) => (n / 1048576).toFixed(1);
    const pct = j.size ? Math.floor((j.got / j.size) * 100) : 0;
    const name = `${j.label} ${j.versionName}`;
    const [title, text, max, now, ongoing] =
      j.stage === "queued"
        ? [`Waiting: ${name}`, "Installs after the one before it", 0, 0, true]
        : j.stage === "downloading"
          ? [
              `Downloading ${name}`,
              `${mb(j.got)} of ${mb(j.size)} MB · ${pct}%${j.attempt > 1 ? ` · try ${j.attempt} of ${TRIES}` : ""}`,
              100,
              pct,
              true,
            ]
          : j.stage === "installing"
            ? [`${j.update ? "Updating" : "Installing"} ${name}`, "Android may ask you", 0, 0, true]
            : j.stage === "done"
              ? [
                  `${j.outcome === "updated" ? "Updated" : j.outcome === "reinstalled" ? "Reinstalled" : "Installed"} ${name}`,
                  `From ${j.from}`,
                  0,
                  0,
                  false,
                ]
              : [
                  j.failedAt === "install" ? `${name} wasn't installed` : `${name} didn't download`,
                  `${j.message ?? "Something went wrong"} · ${j.failedAt === "install" ? "downloaded: tap to install it" : "tap to try again"}`,
                  0,
                  0,
                  false,
                ];
    const said = `${title}|${text}`;
    if (this.noted.get(j.id) === said) return;
    this.noted.set(j.id, said);
    try {
      h.progress(j.id, title, text, max, now, ongoing);
    } catch {
      // a note, not the install
    }
  }

  /** Takes a finished job's card away a moment later (not a newer job of the same id); a failed one stays. */
  private end(id: string): void {
    const job = this.jobs.get(id);
    if (job?.stage === "failed") return;
    setTimeout(() => {
      if (this.jobs.get(id) !== job) return;
      this.drop(id);
      this.sent.delete(id);
      this.noted.delete(id);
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

  /** Marks every finished install as seen (the Apps page shows them): the strip lets them go. */
  acknowledge(): void {
    let changed = false;
    for (const j of this.jobs.values())
      if ((j.stage === "done" || j.stage === "failed") && !j.seen) {
        j.seen = true;
        changed = true;
      }
    if (changed) this.set("", {});
  }

  /** Takes a failed install off the list. */
  dismiss(id: string): void {
    const j = this.jobs.get(id);
    if (!j || (j.stage !== "failed" && j.stage !== "done")) return;
    this.jobs.delete(id);
    this.drop(id);
    this.sent.delete(id);
    this.noted.delete(id);
    try {
      this.host.progressClose?.(id);
    } catch {
      // nothing to close
    }
    this.publish();
  }

  /** Deletes a job's kept download. */
  private drop(id: string): void {
    const f = this.files.get(id);
    this.files.delete(id);
    if (f) void this.fs.remove(f.path).catch(() => undefined);
  }

  /**
   * A failed job again, from the step it stopped at: its install, with the
   * download kept (checked again first), or else the download.
   */
  retry(id: string): Promise<Done<InstallOutcome>> {
    const s = this.sent.get(id);
    const j = this.jobs.get(id);
    if (!s || !j) return Promise.reject(new Error("nothing to try again"));
    if (j.stage !== "failed")
      return Promise.reject(new Error(`${j.label} ${j.versionName} is already on its way`));
    const kept = this.files.get(id);
    if (j.failedAt === "install" && kept) {
      this.set(id, { stage: "queued", failedAt: null, outcome: null, message: null, seen: false });
      const run = this.line.then(() => this.reinstall(s.item, s.from, kept));
      this.line = run.catch(() => undefined);
      return run;
    }
    this.drop(id);
    return this.fetch(s.item, s.from);
  }

  /** Install again from the kept download: whole still (size, readable, hash), then install. */
  private async reinstall(
    item: ShelfItem,
    from: string,
    kept: { path: string; apk: ApkInfo },
  ): Promise<Done<InstallOutcome>> {
    try {
      const on = await this.fs.stat(kept.path).catch(() => null);
      let whole = !!on && on.size === item.size;
      if (whole) {
        const info = await this.host.apkInfo(kept.path).catch(() => null);
        const sha = (info as { sha256?: string } | null)?.sha256;
        whole = !!info && !(sha && item.sha256 && sha !== item.sha256);
      }
      if (!whole) {
        // Gone or damaged since (Android may clear a cache): download it again.
        this.drop(item.id);
        return await this.run(item, from);
      }
    } catch (e) {
      this.set(item.id, { stage: "failed", failedAt: "install", message: (e as Error).message });
      this.end(item.id);
      throw e;
    }
    return this.installStep(item, from, kept.path, kept.apk);
  }

  private publish(): void {
    const list = this.current();
    for (const cb of this.subs) cb(list);
  }

  /** Downloads a build from the laptop's shelf, then installs it (after any sent before it). */
  fetch(item: ShelfItem, from: string): Promise<Done<InstallOutcome>> {
    if (item.size > PACKAGE_MAX) return Promise.reject(new Error("too big for an app"));
    if (!this.shelf()) return Promise.reject(new Error("the laptop isn't connected"));
    const was = this.jobs.get(item.id);
    if (
      was &&
      (was.stage === "queued" || was.stage === "downloading" || was.stage === "installing")
    )
      return Promise.reject(new Error(`${item.label} ${item.versionName} is already on its way`));
    const busy = [...this.jobs.values()].some(
      (j) => j.stage === "downloading" || j.stage === "installing" || j.stage === "queued",
    );
    this.sent.set(item.id, { item, from });
    this.jobs.set(item.id, {
      id: item.id,
      package: item.package,
      icon: item.icon ?? null,
      label: item.label,
      versionName: item.versionName,
      from,
      size: item.size,
      got: 0,
      stage: busy ? "queued" : "downloading",
      failedAt: null,
      update: false,
      attempt: 1,
      seen: false,
      outcome: null,
      message: null,
      at: this.now(),
    });
    this.publish();
    const run = this.line.then(() => this.run(item, from));
    this.line = run.catch(() => undefined);
    return run;
  }

  /** One install: download (again, if it arrives damaged) and check it, then install it. */
  private async run(item: ShelfItem, from: string): Promise<Done<InstallOutcome>> {
    this.set(item.id, { stage: "downloading", failedAt: null, outcome: null, message: null });
    // Out of the app, its notification shows how far (in it, the strip does).
    if (!this.host.progress)
      this.host.notify(
        `Downloading ${item.label} ${item.versionName}`,
        `From the laptop, for ${from}`,
      );
    const dir = await this.host.dir();
    await this.fs.mkdir(dir).catch(() => undefined);
    const path = `${dir}/${item.package}-${item.versionCode}.apk`;
    let apk: ApkInfo | null = null;
    try {
      for (let attempt = 1; !apk; attempt++) {
        this.set(item.id, { stage: "downloading", got: 0, attempt });
        try {
          apk = await this.download(item, path);
        } catch (e) {
          if (!(e instanceof Damaged) || attempt >= TRIES) throw e;
          this.set(item.id, { message: `${e.message}: downloading it again` });
        }
      }
    } catch (e) {
      await this.fs.remove(path).catch(() => undefined);
      this.set(item.id, {
        stage: "failed",
        failedAt: "download",
        outcome: "failed",
        message: (e as Error).message,
      });
      if (!this.host.progress)
        this.host.notify(`Couldn't download ${item.label}`, (e as Error).message);
      this.end(item.id);
      throw e;
    }
    this.files.set(item.id, { path, apk });
    return this.installStep(item, from, path, apk);
  }

  /** The install, from a checked download: kept when it fails, so Install again needs no download. */
  private async installStep(
    item: ShelfItem,
    from: string,
    path: string,
    apk: ApkInfo,
  ): Promise<Done<InstallOutcome>> {
    const before = await this.host.installed(apk.package).catch(() => null);
    this.set(item.id, { stage: "installing", message: null, update: !!before });
    try {
      // Android's dialog swiped away without an answer never says so: after
      // 10 minutes it's given up, so the job ends and can be tried again.
      let timer: ReturnType<typeof setTimeout> | undefined;
      const done = await Promise.race([
        this.installFile(path, apk, from),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("no answer to Android's install dialog in 10 minutes")),
            INSTALL_WAIT_MS,
          );
        }),
      ]).finally(() => clearTimeout(timer));
      const ok = ["installed", "updated", "reinstalled"].includes(done.value.outcome);
      if (ok) this.drop(item.id);
      this.set(item.id, {
        stage: ok ? "done" : "failed",
        failedAt: ok ? null : "install",
        outcome: done.value.outcome,
        message: done.value.message,
      });
      if (!ok && !this.host.progress)
        this.host.notify(
          `${item.label} wasn't installed`,
          done.value.message ?? "Open ekatva's Apps page to install it again",
        );
      return done;
    } catch (e) {
      this.set(item.id, {
        stage: "failed",
        failedAt: "install",
        outcome: "failed",
        message: (e as Error).message,
      });
      if (!this.host.progress)
        this.host.notify(`Couldn't install ${item.label}`, (e as Error).message);
      throw e;
    } finally {
      this.end(item.id);
    }
  }

  /** Fetches the build piece by piece, then checks it arrived whole: its size, that Android can read it, its hash. */
  private async download(item: ShelfItem, path: string): Promise<ApkInfo> {
    if (!this.shelf()) throw new Error("the laptop isn't connected");
    await this.fs.write(path, "");
    let got = 0;
    for (let eof = false; !eof; ) {
      const r = await this.piece(item, got);
      await this.fs.append(path, r.data);
      got += b64Length(r.data);
      eof = r.eof || got >= item.size;
      this.set(item.id, { got });
    }
    if (got !== item.size) throw new Error(`downloaded ${got} of ${item.size} bytes: try again`);
    const on = await this.fs.stat(path);
    if (on && on.size !== item.size)
      throw new Damaged(`the download arrived damaged (${on.size} of ${item.size} bytes)`);
    let info: Omit<ApkInfo, "size">;
    try {
      info = await this.host.apkInfo(path);
    } catch {
      throw new Damaged("the download arrived damaged (Android couldn't read it)");
    }
    const sha = (info as { sha256?: string }).sha256;
    if (sha && item.sha256 && sha !== item.sha256)
      throw new Damaged("the download doesn't match the build on the laptop");
    return { ...info, size: item.size };
  }

  /**
   * One piece of the build. The link may drop for a moment (the laptop busy,
   * the phone changing networks): the piece is asked again, from the same
   * byte, once the laptop answers, for up to two minutes.
   */
  private async piece(item: ShelfItem, offset: number): Promise<{ data: string; eof: boolean }> {
    const until = this.now() + LINK_WAIT_MS;
    let waited = false;
    for (;;) {
      const read = this.shelf();
      if (read)
        try {
          const r = await read(item.id, offset, PIECE);
          if (waited) this.set(item.id, { message: null });
          return r;
        } catch {
          // the link dropped mid-piece: wait for it below
        }
      if (this.now() >= until)
        throw new Error("the laptop stopped answering for two minutes: try again");
      if (!waited) this.set(item.id, { message: "waiting for the laptop" });
      waited = true;
      await this.sleep(2000);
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
    if (!this.host.progress)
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
