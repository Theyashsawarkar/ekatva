import { describe, expect, it } from "vitest";
import { type Entry, searchLog } from "../src/journal.js";

const entry = (seq: number, summary: string, more: Partial<Entry> = {}): Entry =>
  ({
    v: 1,
    seq,
    at: new Date(1_700_000_000_000 + seq * 1000).toISOString(),
    host: "h",
    actor: { key: "k", name: seq % 2 ? "Claude" : "you" },
    action: "x",
    summary,
    ok: true,
    prev: "",
    hash: "",
    ...more,
  }) as Entry;

// 2500 entries: more than one page, so the search can't be just the last page.
const log: Entry[] = [];
for (let i = 1; i <= 2500; i++)
  log.push(entry(i, i === 7 ? "Sent beach-sunset.jpg to the phone" : `Did thing ${i}`));
log.push(entry(2501, "Undid #7", { undoes: 7 }));
log[9] = entry(10, "Locked the phone", { ok: false });
log[11] = entry(12, "Set jyoti", { undo: { kind: "jyoti", data: {} } as Entry["undo"] });
const since = async (after: number, limit: number) =>
  log.filter((e) => e.seq > after).slice(0, limit);

describe("searchLog: the whole log, not a page of it", () => {
  it("finds an old entry by words in any order and case", async () => {
    const r = await searchLog(since, {
      query: "PHONE beach",
      status: "all",
      order: "newest",
      limit: 50,
    });
    expect(r.map((e) => e.seq)).toEqual([7]);
  });

  it("filters by status, with undone known from a later entry", async () => {
    const q = { query: "", order: "newest" as const, limit: 50 };
    expect((await searchLog(since, { ...q, status: "failed" })).map((e) => e.seq)).toEqual([10]);
    expect((await searchLog(since, { ...q, status: "undone" })).map((e) => e.seq)).toEqual([7]);
    expect((await searchLog(since, { ...q, status: "undoable" })).map((e) => e.seq)).toEqual([12]);
  });

  it("keeps the newest or the oldest, up to the limit", async () => {
    const q = { query: "thing", status: "all" as const, limit: 3 };
    expect((await searchLog(since, { ...q, order: "newest" })).map((e) => e.seq)).toEqual([
      2500, 2499, 2498,
    ]);
    expect((await searchLog(since, { ...q, order: "oldest" })).map((e) => e.seq)).toEqual([
      1, 2, 3,
    ]);
  });

  it("searches who asked and #seq too", async () => {
    const r = await searchLog(since, {
      query: "#2499 claude",
      status: "all",
      order: "newest",
      limit: 5,
    });
    expect(r.map((e) => e.seq)).toEqual([2499]);
  });
});
