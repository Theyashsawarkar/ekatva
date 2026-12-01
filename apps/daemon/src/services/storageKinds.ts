/**
 * What fills the laptop's disk, by kind (2026-12-01): pictures, videos,
 * music, APKs, archives, PDFs & documents, each with its size, how many, and
 * its biggest files. The phone's Files shows it under the free space.
 *
 * A quiet scan: `find` over the shared folders at the lowest priority (nice
 * 19, idle I/O), skipping hidden folders and node_modules (their bytes still
 * count in "other": the disk's used space minus these). Once ~2 minutes after
 * the daemon starts when the last scan is older than 20 hours, then once a
 * day: one timer, no polling. The result is kept in the state folder, so a
 * restart shows the last one at once. Private files count in the sizes; their
 * names are only given to a phone that may see private files.
 */

import type { ChildProcess } from "node:child_process";
import { spawn as realSpawn } from "node:child_process";
import { readFile, rename, writeFile } from "node:fs/promises";

export type Kind = "pictures" | "videos" | "music" | "apks" | "archives" | "docs";
export const KINDS: readonly Kind[] = ["pictures", "videos", "music", "apks", "archives", "docs"];

const EXT: Record<Kind, string[]> = {
  pictures: "jpg jpeg png gif webp heic heif bmp svg dng raw tif tiff avif".split(" "),
  videos: "mp4 mkv mov avi webm m4v 3gp flv wmv mpg mpeg".split(" "),
  music: "mp3 flac ogg opus m4a wav aac wma alac".split(" "),
  apks: "apk apks xapk aab".split(" "),
  archives: "zip rar 7z tar gz tgz bz2 xz zst iso jar".split(" "),
  docs: "pdf doc docx odt rtf txt md epub xls xlsx ods ppt pptx odp csv".split(" "),
};
const BY_EXT = new Map<string, Kind>();
for (const k of KINDS) for (const e of EXT[k]) BY_EXT.set(e, k);

/** A file's kind by its extension, or null (it counts in "other"). */
export function kindOf(name: string): Kind | null {
  const dot = name.lastIndexOf(".");
  if (dot < 0 || dot === name.length - 1) return null;
  return BY_EXT.get(name.slice(dot + 1).toLowerCase()) ?? null;
}

export interface KindTotals {
  bytes: number;
  count: number;
  /** The biggest files of this kind, biggest first. */
  top: { path: string; size: number }[];
}

export interface KindScanResult {
  /** When it was scanned (ms). */
  at: number;
  kinds: Record<Kind, KindTotals>;
}

/** How many of each kind's biggest files are kept. */
const TOP = 30;
const STALE_MS = 20 * 3600_000;
const DAY_MS = 24 * 3600_000;

const inside = (p: string, dir: string) =>
  p === dir || p.startsWith(dir.endsWith("/") ? dir : `${dir}/`);

/** Adds one file to the totals (exported for tests). */
export function add(r: Record<Kind, KindTotals>, path: string, size: number): void {
  const k = kindOf(path);
  if (!k || !Number.isFinite(size) || size < 0) return;
  const t = r[k];
  t.bytes += size;
  t.count += 1;
  if (t.top.length < TOP || size > (t.top.at(-1)?.size ?? 0)) {
    const i = t.top.findIndex((x) => x.size < size);
    t.top.splice(i < 0 ? t.top.length : i, 0, { path, size });
    if (t.top.length > TOP) t.top.pop();
  }
}

export const empty = (): Record<Kind, KindTotals> => {
  const out = {} as Record<Kind, KindTotals>;
  for (const k of KINDS) out[k] = { bytes: 0, count: 0, top: [] };
  return out;
};

export type Spawn = typeof realSpawn;

/** A saved scan, if it's one (a broken or older cache file is ignored). */
export function validScan(v: unknown): KindScanResult | null {
  if (!v || typeof v !== "object") return null;
  const r = v as { at?: unknown; kinds?: Record<string, unknown> };
  if (typeof r.at !== "number" || !r.kinds || typeof r.kinds !== "object") return null;
  for (const k of KINDS) {
    const t = r.kinds[k] as Partial<KindTotals> | undefined;
    if (!t || typeof t.bytes !== "number" || typeof t.count !== "number" || !Array.isArray(t.top))
      return null;
    if (!t.top.every((x) => x && typeof x.path === "string" && typeof x.size === "number"))
      return null;
  }
  return r as KindScanResult;
}

/**
 * The folders to scan: absolute (never a word find would take for an
 * option), and none inside another (it would be counted twice).
 */
export function scanRoots(roots: string[]): string[] {
  const abs = [
    ...new Set(roots.filter((r) => r.startsWith("/")).map((r) => r.replace(/\/+$/, "") || "/")),
  ];
  return abs.filter((r) => !abs.some((o) => o !== r && inside(r, o)));
}

export class KindScan {
  private last: KindScanResult | null = null;
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<void> | null = null;
  private child: ChildProcess | null = null;
  private stopped = false;

  constructor(
    private readonly roots: string[],
    private readonly forbidden: string[],
    private readonly cacheFile: string,
    private readonly spawn: Spawn = realSpawn,
    private readonly log: (m: string) => void = () => undefined,
  ) {}

  /** The last scan (null before the first one). */
  get(): KindScanResult | null {
    return this.last;
  }

  /** Reads the last result, then scans when it's old: in `firstMs`, and once a day after. */
  async start(firstMs = 120_000): Promise<void> {
    this.stopped = false;
    try {
      this.last = validScan(JSON.parse(await readFile(this.cacheFile, "utf8")));
    } catch {
      this.last = null;
    }
    const age = this.last ? Date.now() - this.last.at : Number.POSITIVE_INFINITY;
    this.schedule(age > STALE_MS ? firstMs : STALE_MS - age);
  }

  /** No more scans: the timer goes, and a scan running now is ended. */
  stop(): void {
    this.stopped = true;
    this.clear();
    this.child?.kill();
  }

  private clear(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule(ms: number): void {
    this.clear();
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      void this.scan().finally(() => this.schedule(DAY_MS));
    }, ms);
    this.timer.unref?.();
  }

  /** One scan now (at the lowest priority); resolves when it's done and saved. */
  scan(): Promise<void> {
    if (this.running) return this.running;
    this.running = this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(): Promise<void> {
    const roots = scanRoots(this.roots);
    if (!roots.length) return;
    const totals = empty();
    // find ROOTS -xdev -mindepth 1 ( -name '.*' -o -name node_modules ) -prune -o -type f -printf '%s\t%p\0'
    // (-mindepth 1: a shared folder whose own name starts with a dot is still
    // scanned; NUL after each: a file name may hold a newline, never a NUL.)
    const args = [
      "-n",
      "19",
      "ionice",
      "-c3",
      "find",
      ...roots,
      "-xdev",
      "-mindepth",
      "1",
      "(",
      "-name",
      ".*",
      "-o",
      "-name",
      "node_modules",
      ")",
      "-prune",
      "-o",
      "-type",
      "f",
      "-printf",
      "%s\\t%p\\0",
    ];
    const child = this.spawn("nice", args, { stdio: ["ignore", "pipe", "ignore"] });
    this.child = child;
    // A spawn that fails (EAGAIN, EMFILE) emits "error": without a listener
    // that would end the daemon. The scan is skipped; the last one stays.
    let failed: Error | null = null;
    child.once("error", (e) => {
      failed = e;
      child.stdout?.destroy();
    });
    // Decoded as a stream: a character split across two chunks stays whole.
    child.stdout?.setEncoding("utf8");
    let rest = "";
    const take = (record: string) => {
      const tab = record.indexOf("\t");
      if (tab < 0) return;
      const path = record.slice(tab + 1);
      if (this.forbidden.some((f) => inside(path, f))) return;
      add(totals, path, Number(record.slice(0, tab)));
    };
    try {
      for await (const chunk of child.stdout as AsyncIterable<Buffer | string>) {
        rest += chunk.toString();
        let nul = rest.indexOf("\0");
        while (nul >= 0) {
          take(rest.slice(0, nul));
          rest = rest.slice(nul + 1);
          nul = rest.indexOf("\0");
        }
      }
    } catch {
      // the stream was ended (a spawn error, or stop())
    }
    this.child = null;
    const code = await new Promise<number | null>((resolve) => {
      if (failed || child.exitCode !== null) resolve(child.exitCode);
      else child.once("close", (c) => resolve(c));
    });
    // 126/127: nice, ionice or find isn't there. find itself exits 1 on any
    // unreadable folder, which is fine: what it could read still counts.
    if (this.stopped) return;
    if (failed || code === 126 || code === 127) {
      this.log(
        `storage by kind: the scan didn't run (${failed ? (failed as Error).message : `exit ${code}`})`,
      );
      return;
    }
    this.last = { at: Date.now(), kinds: totals };
    try {
      const tmp = `${this.cacheFile}.tmp`;
      await writeFile(tmp, JSON.stringify(this.last), { mode: 0o600 });
      await rename(tmp, this.cacheFile);
    } catch (e) {
      this.log(`storage by kind: can't save (${(e as Error).message})`);
    }
  }
}
