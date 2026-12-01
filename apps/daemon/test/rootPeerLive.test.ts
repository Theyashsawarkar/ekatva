/**
 * The real window check (windowPeer.ts, no stand-in) against a real socket:
 * a program that isn't dvarapala's window is refused the password, and the
 * request still goes on: the daemon keeps reading that socket afterwards.
 * (2026-12-01: the first fix handed the socket itself to a helper; Node then
 * stopped reading it, the window's "done" never arrived, and the request,
 * and the phone's sheet with it, stayed on "checking" for good.)
 */
import * as fs from "node:fs/promises";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { RootBridge } from "../src/services/root.js";

const until = async (f: () => boolean, ms = 3000) => {
  for (let t = 0; t < ms / 10 && !f(); t++) await new Promise((r) => setTimeout(r, 10));
};

describe("the real window check, end to end", () => {
  it("refuses a stand-in, and the request still ends when its window says so", async () => {
    const dir = await fs.mkdtemp(join(tmpdir(), "ekatva-peer-"));
    const sock = join(dir, "root.sock");
    const bridge = new RootBridge(
      sock,
      () => undefined,
      () => undefined,
      null,
      join(dir, "log"),
    );
    await bridge.listen();
    const s = connect(sock);
    await new Promise((r) => s.once("connect", r));
    let got = "";
    s.setEncoding("utf8");
    s.on("data", (d: string) => {
      got += d;
    });
    s.write(
      `${JSON.stringify({ t: "request", v: 1, via: "anumati", requester: "test", commands: [{ cmd: "id", why: "x" }] })}\n`,
    );
    await until(() => bridge.list().length === 1);
    const id = bridge.list()[0]?.id ?? "";
    // This test's process isn't dvarapala's window: no password for it.
    await expect(bridge.respond(id, true, "made-up-pw", [0])).rejects.toThrow(/isn't sent/);
    expect(got).not.toContain("made-up-pw");
    // …and the socket is still read: what the window says next arrives.
    s.write(`${JSON.stringify({ t: "checking", by: "laptop" })}\n`);
    await until(() => bridge.list()[0]?.state === "checking");
    expect(bridge.list()[0]?.state).toBe("checking");
    s.write(`${JSON.stringify({ t: "done", status: "completed", by: "laptop" })}\n`);
    await until(() => bridge.list().length === 0);
    expect(bridge.list()).toEqual([]);
    s.destroy();
    await bridge.close();
  }, 15_000);
});
