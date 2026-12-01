import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readApk } from "../src/services/apk.js";

const FIXTURE = join(import.meta.dirname, "fixtures/installtest.apk");

describe("reading an APK on the laptop", () => {
  it("finds its package, version and name in the binary manifest", async () => {
    expect(await readApk(FIXTURE)).toEqual({
      package: "dev.ekatva.installtest",
      versionCode: 2,
      versionName: "1.1",
      label: "ekatva install test",
    });
  });

  it("says so for something that isn't an APK", async () => {
    await expect(readApk(join(import.meta.dirname, "apk.test.ts"))).rejects.toThrow(/not a zip/);
  });
});
