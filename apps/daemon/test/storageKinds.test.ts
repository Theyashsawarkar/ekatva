import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  add,
  empty,
  KindScan,
  kindOf,
  scanRoots,
  validScan,
} from "../src/services/storageKinds.js";

describe("what fills the disk, by kind", () => {
  it("knows a file's kind by its extension, any case", () => {
    expect(kindOf("trip.MP4")).toBe("videos");
    expect(kindOf("a.tar.gz")).toBe("archives");
    expect(kindOf("app-release.apk")).toBe("apks");
    expect(kindOf("notes")).toBeNull();
    expect(kindOf("main.rs")).toBeNull();
  });

  it("adds up sizes and keeps the biggest, biggest first", () => {
    const t = empty();
    add(t, "/x/a.jpg", 10);
    add(t, "/x/b.jpg", 30);
    add(t, "/x/c.jpg", 20);
    add(t, "/x/d.bin", 99);
    expect(t.pictures.bytes).toBe(60);
    expect(t.pictures.count).toBe(3);
    expect(t.pictures.top.map((f) => f.size)).toEqual([30, 20, 10]);
  });

  it("scans a folder (skipping hidden ones and what's forbidden), and keeps the result", async () => {
    const root = mkdtempSync(join(tmpdir(), "ekatva-kinds-"));
    mkdirSync(join(root, "Pictures"));
    mkdirSync(join(root, ".cache"));
    mkdirSync(join(root, "secret"));
    writeFileSync(join(root, "Pictures/one.png"), Buffer.alloc(1000));
    writeFileSync(join(root, "Pictures/clip.mp4"), Buffer.alloc(3000));
    writeFileSync(join(root, ".cache/hidden.png"), Buffer.alloc(5000));
    writeFileSync(join(root, "secret/key.pdf"), Buffer.alloc(700));
    const cache = join(root, "kinds.json");
    const scan = new KindScan([root], [join(root, "secret")], cache);
    await scan.scan();
    const r = scan.get();
    expect(r?.kinds.pictures).toMatchObject({ bytes: 1000, count: 1 });
    expect(r?.kinds.videos.bytes).toBe(3000);
    expect(r?.kinds.docs.count).toBe(0);
    // A daemon starting again reads it back at once.
    const again = new KindScan([root], [], cache);
    await again.start(60_000);
    again.stop();
    expect(again.get()?.kinds.videos.bytes).toBe(3000);
  });

  it("a file name with a newline can't add a made-up entry", async () => {
    const root = mkdtempSync(join(tmpdir(), "ekatva-kinds-"));
    // A folder named so that a newline-split reader would see "999999<tab>/etc/x.pdf".
    const evil = join(root, "a\n999999\t");
    mkdirSync(evil);
    mkdirSync(join(evil, "etc"), { recursive: true });
    writeFileSync(join(evil, "etc/x.pdf"), Buffer.alloc(10));
    const scan = new KindScan([root], [], join(root, "k.json"));
    await scan.scan();
    const docs = scan.get()?.kinds.docs;
    expect(docs?.count).toBe(1);
    expect(docs?.bytes).toBe(10);
    expect(docs?.top[0]?.path).toBe(join(evil, "etc/x.pdf"));
  });

  it("scans a shared folder whose own name starts with a dot", async () => {
    const root = join(mkdtempSync(join(tmpdir(), "ekatva-kinds-")), ".shared");
    mkdirSync(root);
    writeFileSync(join(root, "a.pdf"), Buffer.alloc(5));
    const scan = new KindScan([root], [], join(root, "..", "k.json"));
    await scan.scan();
    expect(scan.get()?.kinds.docs.bytes).toBe(5);
  });

  it("scans each folder once, and never takes a root for an option", () => {
    expect(
      scanRoots(["/home/u", "/home/u/Pictures", "/home/u/", "-delete", "rel/dir", "/srv"]),
    ).toEqual(["/home/u", "/srv"]);
  });

  it("ignores a broken or older cache file", () => {
    expect(validScan(null)).toBeNull();
    expect(validScan({ at: 1, kinds: {} })).toBeNull();
    expect(validScan({ at: "x", kinds: empty() })).toBeNull();
    expect(validScan({ at: 1, kinds: empty() })?.at).toBe(1);
  });

  it("stop() ends a running scan and plans no other", async () => {
    let killed = false;
    const { EventEmitter } = await import("node:events");
    const { PassThrough } = await import("node:stream");
    const fake = (() => {
      const c = new EventEmitter() as EventEmitter & {
        stdout: InstanceType<typeof PassThrough>;
        exitCode: number | null;
        kill: () => boolean;
      };
      c.stdout = new PassThrough();
      c.exitCode = null;
      c.kill = () => {
        killed = true;
        c.stdout.end();
        c.exitCode = 143;
        c.emit("close", 143);
        return true;
      };
      return c;
    }) as unknown as ConstructorParameters<typeof KindScan>[3];
    const root = mkdtempSync(join(tmpdir(), "ekatva-kinds-"));
    const scan = new KindScan([root], [], join(root, "k.json"), fake);
    const running = scan.scan();
    scan.stop();
    await running;
    expect(killed).toBe(true);
    expect(scan.get()).toBeNull();
  });
});
