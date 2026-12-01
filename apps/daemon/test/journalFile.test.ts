import { appendFile, mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Journal } from "@ekatva/protocol";
import { describe, expect, it } from "vitest";
import { FileStore } from "../src/journalFile.js";

describe("the journal on disk", () => {
  it("cuts a torn last line off, so the next entry isn't lost with it", async () => {
    const file = join(await mkdtemp(join(tmpdir(), "ekatva-jf-")), "journal.jsonl");
    const j = new Journal(await FileStore.open(file), "laptop");
    await j.record({ actor: { key: "k", name: "you" }, action: "a", summary: "one", ok: true });
    // A crash mid-write: half a line at the end.
    await appendFile(file, '{"v":1,"seq":2,"summ');
    const j2 = new Journal(await FileStore.open(file), "laptop");
    await j2.record({ actor: { key: "k", name: "you" }, action: "b", summary: "two", ok: true });
    const again = await FileStore.open(file);
    const all = await again.since(0, 100);
    expect(all.map((e) => e.summary)).toEqual(["one", "two"]);
    expect((await readFile(file, "utf8")).endsWith("\n")).toBe(true);
  });
});
