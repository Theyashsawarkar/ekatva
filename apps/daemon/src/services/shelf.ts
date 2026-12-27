/**
 * The app shelf (2026-12-01): where the agents on this laptop put the apps
 * they build, for the phone to download and install. One folder per app
 * (~/.local/share/ekatva/shelf/<package>/), the last few versions of each,
 * and an index: its name, version, size, hash, who put it there and when.
 *
 * Publishing is only putting a file here; the phone always downloads it (its
 * progress shown there) and then installs it, so a dropped link means
 * downloading again, never half an app.
 */
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Done, ShelfItem } from "@ekatva/protocol";
import { TRPCError } from "@trpc/server";
import { apkIcon, readApk } from "./apk.js";

export const SHELF_DIR = join(homedir(), ".local/share/ekatva/shelf");

/** A build as kept here: where its file is too (never sent to the phone). */
type Stored = ShelfItem & { file: string };
const pub = ({ file: _f, ...it }: Stored): ShelfItem => it;

const sha256 = (path: string) =>
  new Promise<string>((resolve, reject) => {
    const h = createHash("sha256");
    createReadStream(path)
      .on("data", (d) => h.update(d))
      .on("end", () => resolve(h.digest("hex")))
      .on("error", reject);
  });

export class Shelf {
  constructor(
    private readonly dir = SHELF_DIR,
    /** Versions kept of each app. */
    private readonly keep = 3,
    private readonly now: () => number = Date.now,
  ) {}

  private get index(): string {
    return join(this.dir, "index.json");
  }

  /** Changes to the index, one at a time (two agents publishing at once lost one). */
  private queue: Promise<unknown> = Promise.resolve();
  private one<T>(f: () => Promise<T>): Promise<T> {
    const run = this.queue.then(f, f);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async items(): Promise<Stored[]> {
    try {
      const v = JSON.parse(await readFile(this.index, "utf8"));
      return Array.isArray(v) ? (v as Stored[]) : [];
    } catch {
      return [];
    }
  }

  private async save(items: Stored[]): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    const tmp = `${this.index}.tmp`;
    await writeFile(tmp, JSON.stringify(items, null, 2));
    await rename(tmp, this.index);
  }

  /** Newest first. Builds shelved before icons were read get theirs now (once). */
  async list(): Promise<ShelfItem[]> {
    let items = await this.items();
    if (items.some((x) => x.icon === undefined))
      items = await this.one(async () => {
        const all = await this.items();
        for (const x of all)
          if (x.icon === undefined) x.icon = await apkIcon(x.file).catch(() => null);
        await this.save(all);
        return all;
      });
    return items.sort((a, b) => b.at - a.at).map(pub);
  }

  private async get(id: string): Promise<Stored> {
    const it = (await this.items()).find((x) => x.id === id);
    if (!it)
      throw new TRPCError({ code: "NOT_FOUND", message: "that build isn't on the shelf any more" });
    return it;
  }

  /** Puts an APK on the shelf (a rebuild of the same version replaces it). */
  add(path: string, from: string): Promise<Done<ShelfItem>> {
    return this.one(() => this.adding(path, from));
  }

  private async adding(path: string, from: string): Promise<Done<ShelfItem>> {
    let size: number;
    try {
      const st = await stat(path);
      if (!st.isFile()) throw new Error("not a file");
      size = st.size;
    } catch {
      throw new TRPCError({ code: "NOT_FOUND", message: `there's no file at ${path}` });
    }
    let apk: Awaited<ReturnType<typeof readApk>>;
    try {
      apk = await readApk(path);
    } catch (e) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `${path} isn't an app Android installs: ${(e as Error).message}`,
      });
    }
    const hash = await sha256(path);
    const folder = join(this.dir, apk.package);
    await mkdir(folder, { recursive: true });
    const file = join(folder, `${apk.versionCode}-${hash.slice(0, 12)}.apk`);
    await copyFile(path, file);
    const item: Stored = {
      // Its content in its id: a rebuild with the same version is another item,
      // so a download under way never gets bytes from two builds.
      id: `${apk.package}@${apk.versionCode}@${hash.slice(0, 12)}`,
      package: apk.package,
      label: apk.label,
      versionName: apk.versionName,
      versionCode: apk.versionCode,
      size,
      sha256: hash,
      from,
      at: this.now(),
      icon: await apkIcon(file).catch(() => null),
      file,
    };
    const all = await this.items();
    // The same version built again replaces the one before it.
    const replaced = all.filter(
      (x) => x.package === item.package && x.versionCode === item.versionCode && x.id !== item.id,
    );
    for (const r of replaced) if (r.file !== file) await rm(r.file, { force: true });
    let next = [item, ...all.filter((x) => x.id !== item.id && !replaced.includes(x))];
    // The last few versions of each app; older files go.
    const mine = next
      .filter((x) => x.package === apk.package)
      .sort((a, b) => b.versionCode - a.versionCode);
    for (const old of mine.slice(this.keep)) {
      await rm(old.file, { force: true });
      next = next.filter((x) => x.id !== old.id);
    }
    await this.save(next);
    return {
      value: pub(item),
      summary: `Put ${apk.label} ${apk.versionName} on the app shelf${from ? ` (from ${from})` : ""}`,
    };
  }

  /** A piece of a build, base64 (the phone downloads it this way). */
  async read(id: string, offset: number, length: number): Promise<{ data: string; eof: boolean }> {
    const it = await this.get(id);
    const f = await open(it.file, "r");
    try {
      const buf = Buffer.alloc(Math.max(0, Math.min(length, it.size - offset)));
      const { bytesRead } = await f.read(buf, 0, buf.length, offset);
      return {
        data: buf.subarray(0, bytesRead).toString("base64"),
        eof: offset + bytesRead >= it.size,
      };
    } finally {
      await f.close();
    }
  }

  /** Takes a build off the shelf. */
  remove(id: string): Promise<Done<null>> {
    return this.one(() => this.removing(id));
  }

  private async removing(id: string): Promise<Done<null>> {
    const it = await this.get(id);
    await rm(it.file, { force: true });
    await this.save((await this.items()).filter((x) => x.id !== id));
    return { value: null, summary: `Took ${it.label} ${it.versionName} off the app shelf` };
  }
}
