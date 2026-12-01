import { describe, expect, it } from "vitest";
import { AUDIT_REPEAT_MS, repeated } from "../src/trpc.js";

describe("repeated (auditOnce reads)", () => {
  it("writes a read once per window, per actor", () => {
    const t = 1_000_000;
    const a = JSON.stringify(["local", "claude", "root.history", null]);
    const b = JSON.stringify(["local", "codex", "root.history", null]);
    expect(repeated(a, t)).toBe(false);
    expect(repeated(a, t + 1000)).toBe(true);
    // Another agent (same key "local", another name) is written.
    expect(repeated(b, t + 1000)).toBe(false);
    // After the window, written again.
    expect(repeated(a, t + AUDIT_REPEAT_MS + 1)).toBe(false);
  });

  it("forgets the oldest reads past its limit, so it can't grow without end", () => {
    const t = 5_000_000;
    const first = "first-read";
    expect(repeated(first, t)).toBe(false);
    for (let i = 0; i < 1000; i++) repeated(`r${i}`, t);
    // Pushed out by 1000 newer ones: written again.
    expect(repeated(first, t)).toBe(false);
  });
});
