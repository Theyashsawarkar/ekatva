/**
 * A journal chain on disk: one JSON entry per line, appended and synced,
 * in a file only you can read. Loaded whole at start (and checked).
 */
import { mkdirSync } from "node:fs";
import { type FileHandle, open, readFile, truncate } from "node:fs/promises";
import { dirname } from "node:path";
import type { Entry, JournalStore } from "@ekatva/protocol";

export class FileStore implements JournalStore {
  private entries: Entry[] = [];
  private fh: FileHandle | null = null;

  private constructor() {}

  static async open(file: string): Promise<FileStore> {
    const s = new FileStore();
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    let size = 0;
    try {
      const text = await readFile(file, "utf8");
      // A last line cut short (a crash, a full disk mid-write) is cut off the
      // file: the next entry would otherwise be glued onto it and lost too.
      const end = text.endsWith("\n") ? text.length : text.lastIndexOf("\n") + 1;
      size = Buffer.byteLength(text.slice(0, end));
      for (const line of text.slice(0, end).split("\n")) {
        if (!line.trim()) continue;
        try {
          s.entries.push(JSON.parse(line));
        } catch {
          // A damaged line inside: the chain check reports the gap.
        }
      }
      if (end < text.length) await truncate(file, size);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
    s.file = file;
    s.size = size;
    s.fh = await open(file, "a", 0o600);
    return s;
  }

  private file = "";
  /** Bytes of whole lines in the file: where a failed append is cut back to. */
  private size = 0;

  async append(e: Entry): Promise<void> {
    if (!this.fh) throw new Error("journal closed");
    const line = `${JSON.stringify(e)}\n`;
    try {
      await this.fh.appendFile(line);
      await this.fh.sync();
    } catch (err) {
      // Part of it may be there (a full disk): cut back to the last whole line.
      await truncate(this.file, this.size).catch(() => undefined);
      throw err;
    }
    this.size += Buffer.byteLength(line);
    this.entries.push(e);
  }

  async last() {
    return this.entries.at(-1) ?? null;
  }

  async since(after: number, limit: number) {
    // seq n sits at index n-1 in an intact chain; scan from there.
    let start = Math.max(0, Math.min(after, this.entries.length));
    if (start > 0 && this.entries[start - 1]?.seq !== after) start = 0;
    const out: Entry[] = [];
    for (let i = start; i < this.entries.length && out.length < limit; i++) {
      const e = this.entries[i] as Entry;
      if (e.seq > after) out.push(e);
    }
    return out;
  }

  async get(seq: number) {
    const guess = this.entries[seq - 1];
    return guess?.seq === seq ? guess : (this.entries.find((e) => e.seq === seq) ?? null);
  }

  async close(): Promise<void> {
    await this.fh?.close();
    this.fh = null;
  }
}
