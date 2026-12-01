import type { RootRequest } from "@ekatva/protocol";
import { describe, expect, it } from "vitest";
import { runEnded } from "../src/daemon.js";

const base: RootRequest = {
  id: "r1",
  via: "anumati",
  requester: "Claude Code",
  reason: "Restart the web server",
  commands: [
    { cmd: "systemctl restart demo", why: "Restart the demo service", as: "root", cwd: null },
    { cmd: "curl -s localhost:8080/health", why: "Check it answers", as: "user", cwd: null },
  ],
  at: 0,
  state: "running",
  attempts: 0,
  by: "phone",
  results: [],
  ref: null,
};

describe("runEnded: the phone's notification when a run ends", () => {
  it("says it's done and how many ran", () => {
    const end = runEnded({
      ...base,
      results: [
        { state: "ok", exit: 0 },
        { state: "ok", exit: 0 },
      ],
    });
    expect(end.title).toBe("Done for Claude Code");
    expect(end.text).toBe("Ran 2 commands · Restart the web server");
  });

  it("names the first command that failed, with its exit code", () => {
    const end = runEnded({
      ...base,
      results: [
        { state: "ok", exit: 0 },
        { state: "failed", exit: 7 },
      ],
    });
    expect(end.title).toBe("A command for Claude Code failed");
    expect(end.text).toBe("Exit 7: Check it answers");
  });

  it("counts one command in the singular, skipped ones not at all", () => {
    const end = runEnded({
      ...base,
      reason: "",
      results: [
        { state: "ok", exit: 0 },
        { state: "skipped", exit: null },
      ],
    });
    expect(end.text).toBe("Ran 1 command");
  });

  it("says Stopped when the window closed before every command ran", () => {
    const end = runEnded(
      {
        ...base,
        results: [
          { state: "ok", exit: 0 },
          { state: "waiting", exit: null },
        ],
      },
      "closed",
    );
    expect(end.title).toBe("Stopped for Claude Code");
    expect(end.text).toBe("Ran 1 of 2 commands (the window closed)");
  });

  it("says Stopped when the runner ended in an error, even with nothing left", () => {
    const end = runEnded(
      {
        ...base,
        results: [
          { state: "ok", exit: 0 },
          { state: "skipped", exit: null },
        ],
      },
      "error",
    );
    expect(end.title).toBe("Stopped for Claude Code");
    expect(end.text).toBe("Ran 1 of 1 command (error)");
  });
});
