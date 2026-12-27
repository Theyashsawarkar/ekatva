import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { iconFile } from "../src/services/apk.js";
import { Shelf } from "../src/services/shelf.js";

const FIXTURE = join(import.meta.dirname, "fixtures/installtest.apk");
let dir: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(join(tmpdir(), "ekatva-shelf-"));
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe("the app shelf", () => {
  it("keeps a build an agent put there, reads it back in pieces, and replaces a rebuild", async () => {
    let t = 1000;
    const shelf = new Shelf(join(dir, "shelf"), 3, () => t);
    const added = await shelf.add(FIXTURE, "Claude Code");
    expect(added.summary).toBe("Put ekatva install test 1.1 on the app shelf (from Claude Code)");
    expect(added.value).toMatchObject({
      id: expect.stringMatching(/^dev\.ekatva\.installtest@2@[0-9a-f]{12}$/),
      package: "dev.ekatva.installtest",
      versionName: "1.1",
      from: "Claude Code",
      at: 1000,
    });
    expect(added.value).not.toHaveProperty("file");
    const size = (await fs.stat(FIXTURE)).size;
    let got = Buffer.alloc(0);
    for (let at = 0, eof = false; !eof; ) {
      const r = await shelf.read(added.value.id, at, 1000);
      const piece = Buffer.from(r.data, "base64");
      got = Buffer.concat([got, piece]);
      at += piece.length;
      eof = r.eof;
    }
    expect(got.equals(await fs.readFile(FIXTURE))).toBe(true);
    expect(got.length).toBe(size);
    t = 2000;
    await shelf.add(FIXTURE, "Codex");
    const list = await shelf.list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ from: "Codex", at: 2000 });
    expect(await fs.readdir(join(dir, "shelf/dev.ekatva.installtest"))).toHaveLength(1);
    await shelf.remove(added.value.id);
    expect(await shelf.list()).toEqual([]);
    await expect(shelf.read(added.value.id, 0, 10)).rejects.toThrow(/isn't on the shelf/);
  });

  it("refuses what isn't an app", async () => {
    const shelf = new Shelf(join(dir, "shelf"));
    await expect(shelf.add(join(dir, "nothing.apk"), "x")).rejects.toThrow(/no file/);
    await fs.writeFile(join(dir, "notes.apk"), "not a zip");
    await expect(shelf.add(join(dir, "notes.apk"), "x")).rejects.toThrow(/isn't an app/);
  });
});

describe("an APK's icon", () => {
  it("takes the largest drawn picture of an adaptive icon's resource", () => {
    const badging =
      "application: label='demo' icon='res/BW.xml'\napplication-icon-640:'res/BW.xml'\n";
    const resources = [
      "    resource 0x7f0f0000 mipmap/ic_launcher",
      "      (mdpi) (file) res/d2.webp",
      "      (xxxhdpi) (file) res/sK.webp",
      "      (xhdpi) (file) res/qs.webp",
      "      (anydpi) (file) res/BW.xml type=XML",
      "    resource 0x7f0f0001 mipmap/ic_launcher_foreground",
      "      (xxxhdpi) (file) res/5c.webp",
    ].join("\n");
    expect(iconFile(badging, resources)).toBe("res/sK.webp");
  });

  it("takes a plain picture icon as it is, and nothing when there's none drawn", () => {
    expect(iconFile("application: label='a' icon='res/i.png'\n", "")).toBe("res/i.png");
    expect(iconFile("application: label='a' icon='res/BW.xml'\n", "")).toBeNull();
  });
});
