/**
 * The laptop's log, read and undone by a phone (the pentest of 2026-12-01):
 * what it may see of others' entries, and what it may undo.
 */
import { describe, expect, it } from "vitest";
import { heldText, Journal, MemoryStore, undoHeld } from "../src/journal.js";
import { type LaptopServices, laptopRouter } from "../src/laptop.js";

const PRIVATE = "/home/u/.ssh";
const isPrivate = (p: string) => p.replace(/^~/, "/home/u").startsWith(PRIVATE);

function setup() {
  const journal = new Journal(new MemoryStore(), "laptop");
  let clip = "hunter2-made-up-secret";
  const undone: string[] = [];
  const services = {
    clipboard: {
      get: async () => clip,
      set: async (text: string) => {
        const before = clip;
        clip = text;
        return {
          value: null,
          summary: "Set the clipboard",
          undo: { kind: "clipboard.set", data: { ref: undoHeld.put(before) } },
        };
      },
    },
    files: {
      isPrivate,
      check: async (p: string, a: { allowPrivate: boolean }) => {
        if (isPrivate(p) && !a.allowPrivate) throw new Error(`${p} is private`);
      },
    },
    undo: async (u: { kind: string }) => {
      undone.push(u.kind);
      return { value: null, summary: `undid ${u.kind}` };
    },
  } as unknown as LaptopServices;
  const as = (grants: string[], key = "PHONEKEY", name = "Pixel") =>
    laptopRouter.createCaller({
      actor: { key, name },
      grants: new Set(grants),
      journal,
      services,
    } as never);
  return { journal, as, undone, clip: () => clip };
}

describe("the laptop's log, as a phone sees it", () => {
  it("never holds the clipboard's previous text, yet undo puts it back", async () => {
    const t = setup();
    await t.as(["clipboard"], "local", "claude").clipboard.set({ text: "new" });
    const log = await t.as(["journal"]).journal.since({ after: 0 });
    expect(JSON.stringify(log)).not.toContain("hunter2");
    const ref = (log[0]?.undo?.data as { ref?: string } | undefined)?.ref;
    expect(heldText({ ref })).toBe("hunter2-made-up-secret");
    // An entry written before (the text inline) still undoes.
    expect(heldText({ text: "old way" })).toBe("old way");
    expect(() => heldText({ ref: "gone" })).toThrow(/can't be undone/);
  });

  it("hides private file names from a phone not allowed them", async () => {
    const t = setup();
    await t.journal.record({
      actor: { key: "local", name: "you" },
      action: "files.remove",
      summary: "Deleted ~/.ssh/id_old",
      input: { path: "~/.ssh/id_old" },
      ok: true,
      undo: { kind: "files.restore", data: { path: "/home/u/.ssh/id_old" } },
    });
    const seen = JSON.stringify(await t.as(["journal"]).journal.since({ after: 0 }));
    expect(seen).not.toContain(".ssh");
    expect(seen).toContain("(a private file)");
    // Searching for it by name finds nothing.
    const found = await t
      .as(["journal"])
      .journal.search({ query: "ssh", status: "all", order: "newest", limit: 10 });
    expect(found).toEqual([]);
    // A phone allowed private files sees it.
    expect(
      JSON.stringify(await t.as(["journal", "files.private"]).journal.since({ after: 0 })),
    ).toContain(".ssh/id_old");
  });

  it("undoes only what the phone could do now: no private files without the grant", async () => {
    const t = setup();
    await t.journal.record({
      actor: { key: "local", name: "you" },
      action: "files.remove",
      summary: "Deleted ~/.ssh/id_old",
      input: { path: "~/.ssh/id_old" },
      ok: true,
      undo: { kind: "files.restore", data: { path: "/home/u/.ssh/id_old" } },
    });
    await expect(t.as(["journal", "files"]).journal.undo({ seq: 1 })).rejects.toThrow(/private/);
    expect(t.undone).toEqual([]);
    await t.as(["journal", "files", "files.private"]).journal.undo({ seq: 1 });
    expect(t.undone).toEqual(["files.restore"]);
  });

  it("undoes a call to an app only with that app's own grant", async () => {
    const t = setup();
    await t.journal.record({
      actor: { key: "local", name: "you" },
      action: "apps.invoke",
      summary: "Asked nada to play",
      input: { app: "nada", method: "play" },
      ok: true,
      undo: { kind: "apps.undo", data: {} },
    });
    // (Its capability is the laptop's own, admin, which no phone holds; even with it,
    // the app's grant is checked.)
    await expect(t.as(["journal", "apps"]).journal.undo({ seq: 1 })).rejects.toThrow();
    await expect(t.as(["journal", "apps", "admin"]).journal.undo({ seq: 1 })).rejects.toThrow(
      /app:nada/,
    );
    await t.as(["journal", "apps", "admin", "app:nada"]).journal.undo({ seq: 1 });
    expect(t.undone).toEqual(["apps.undo"]);
  });
});
