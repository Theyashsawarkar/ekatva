import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { repoLogo } from "../src/services/laptopIcons.js";

// A 1×1 PNG: what a tool's assets/logo.png could be.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

describe("repoLogo: a Vayu tool's own logo, from its program", () => {
  it("finds assets/logo in the program's repo, through a symlink in a command", () => {
    const root = mkdtempSync(join(tmpdir(), "ekatva-logo-"));
    mkdirSync(join(root, "demo-tool/bin"), { recursive: true });
    mkdirSync(join(root, "demo-tool/assets"));
    writeFileSync(join(root, "demo-tool/bin/demo"), "#!/bin/sh\n");
    writeFileSync(join(root, "demo-tool/assets/logo.png"), PNG);
    symlinkSync(join(root, "demo-tool/bin/demo"), join(root, "demo"));
    expect(repoLogo(`python3 ${join(root, "demo")} bridge`)).toBe(PNG.toString("base64"));
  });

  it("looks past an interpreter given by its path, and past a word cut short", () => {
    const root = mkdtempSync(join(tmpdir(), "ekatva-logo2-"));
    mkdirSync(join(root, "tool/bin"), { recursive: true });
    mkdirSync(join(root, "tool/assets"));
    writeFileSync(join(root, "tool/bin/run"), "#!/bin/sh\n");
    writeFileSync(join(root, "tool/assets/logo.png"), PNG);
    expect(repoLogo(`/usr/bin/python3 -I /no/such… ${join(root, "tool/bin/run")} --mcp`)).toBe(
      PNG.toString("base64"),
    );
  });

  it("is null without a program or a logo", () => {
    const root = mkdtempSync(join(tmpdir(), "ekatva-nologo-"));
    writeFileSync(join(root, "plain"), "x");
    expect(repoLogo(null)).toBeNull();
    expect(repoLogo(`node ${join(root, "plain")}`)).toBeNull();
    expect(repoLogo("no-path-here")).toBeNull();
  });
});
