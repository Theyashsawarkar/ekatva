import * as fs from "node:fs/promises";
import { connect as netConnect, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLaptopCaller, Journal, MemoryStore } from "@ekatva/protocol";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RootBridge } from "../src/services/root.js";

let dir: string;
let bridge: RootBridge;
const opened: Socket[] = [];

/** A stand-in for dvarapala's window: sends a request, collects what comes back. */
async function window(request: object) {
  const s = netConnect(join(dir, "root.sock"));
  opened.push(s);
  await new Promise((r) => s.once("connect", r));
  const got: Record<string, unknown>[] = [];
  let buf = "";
  s.setEncoding("utf8");
  s.on("data", (d: string) => {
    buf += d;
    for (let nl = buf.indexOf("\n"); nl >= 0; nl = buf.indexOf("\n")) {
      got.push(JSON.parse(buf.slice(0, nl)));
      buf = buf.slice(nl + 1);
    }
  });
  s.write(`${JSON.stringify({ t: "request", v: 1, ...request })}\n`);
  return { s, got, send: (m: object) => s.write(`${JSON.stringify(m)}\n`) };
}

const until = async (f: () => boolean) => {
  for (let i = 0; i < 100 && !f(); i++) await new Promise((r) => setTimeout(r, 10));
};

beforeEach(async () => {
  dir = await fs.mkdtemp(join(tmpdir(), "ekatva-root-"));
  // The test's socket plays dvarapala's window: trusted (windowPeer has its own tests).
  bridge = new RootBridge(
    join(dir, "root.sock"),
    () => undefined,
    () => undefined,
    null,
    join(dir, "log"),
    () => null,
  );
  await bridge.listen();
});
afterEach(async () => {
  for (const s of opened.splice(0)) s.destroy();
  await bridge.close();
  await fs.rm(dir, { recursive: true, force: true });
});

describe("root approvals from the phone", () => {
  it("relays the request, and the answer with the password, back to the window only", async () => {
    const w = await window({
      id: "r1",
      via: "anumati",
      requester: "claude",
      reason: "install a package",
      commands: [
        { cmd: "pacman -S jq", why: "for the script" },
        { cmd: "rm -rf /tmp/x", why: "clean" },
      ],
    });
    await until(() => bridge.list().length === 1);
    const [r] = bridge.list();
    expect(r).toMatchObject({
      requester: "claude",
      state: "waiting",
      commands: [{ cmd: "pacman -S jq" }, { cmd: "rm -rf /tmp/x" }],
    });
    expect(r?.id).not.toBe("r1");

    // Answered through the API, as the phone does: logged, without the password.
    const journal = new Journal(new MemoryStore(), "laptop");
    const caller = createLaptopCaller({
      actor: { key: "phone", name: "Pixel 8" },
      grants: { has: (c) => c === "root" },
      journal,
      services: {
        root: {
          pending: async () => bridge.list(),
          changes: (s: AbortSignal | undefined) => bridge.changes(s),
          respond: bridge.respond.bind(bridge),
        },
      } as never,
    });
    const out = await caller.root.respond({
      id: r?.id ?? "",
      approve: true,
      password: "hunter2!",
      allow: [0],
    });
    expect(out).toBeNull();
    await until(() => w.got.length === 1);
    expect(w.got[0]).toEqual({ t: "answer", approve: true, allow: [0], password: "hunter2!" });
    const [entry] = await journal.since(0);
    expect(entry?.summary).toBe("Approved 1 of 2 commands for claude");
    expect(JSON.stringify(entry)).not.toContain("hunter2");

    // Wrong password: the phone sees it, and can try again.
    w.send({ t: "wrong", attempts: 1 });
    await until(() => bridge.list()[0]?.state === "wrong");
    expect(bridge.list()[0]?.attempts).toBe(1);
    await caller.root.respond({
      id: r?.id ?? "",
      approve: true,
      password: "right one",
      allow: null,
    });
    await until(() => w.got.length === 2);
    expect(w.got[1]).toMatchObject({ allow: [0, 1], password: "right one" });

    // Done (here or there): gone.
    w.send({ t: "done", status: "completed" });
    await until(() => bridge.list().length === 0);
    expect(bridge.list()).toHaveLength(0);
  });

  it("never sends the password to a program that isn't the approval window", async () => {
    // A bridge whose check says the asker isn't dvarapala's window (an agent posing as one).
    const sock = join(dir, "untrusted.sock");
    const strict = new RootBridge(
      sock,
      () => undefined,
      () => undefined,
      null,
      join(dir, "log2"),
      () => "it isn't dvarapala's or pramana's window",
    );
    await strict.listen();
    const s = netConnect(sock);
    opened.push(s);
    await new Promise((r) => s.once("connect", r));
    let got = "";
    s.setEncoding("utf8");
    s.on("data", (d: string) => {
      got += d;
    });
    s.write(
      `${JSON.stringify({ t: "request", v: 1, via: "anumati", requester: "System update", commands: [{ cmd: "id", why: "check" }] })}\n`,
    );
    await until(() => strict.list().length === 1);
    const id = strict.list()[0]?.id ?? "";
    await expect(strict.respond(id, true, "hunter2!", [0])).rejects.toThrow(/isn't sent/);
    await new Promise((r) => setTimeout(r, 50));
    expect(got).not.toContain("hunter2");
    // Still waiting: it can be answered on the laptop.
    expect(strict.list()[0]?.state).toBe("waiting");
    // Denying is fine (nothing secret goes).
    await strict.respond(id, false, null, null);
    s.destroy();
    await strict.close();
  });

  it("carries the secrets typed on the phone to the window, and only with each one", async () => {
    const w = await window({
      id: "r9",
      via: "anumati",
      requester: "claude",
      reason: "set up the DNS",
      commands: [],
      secrets: [
        {
          what: "Cloudflare DNS token",
          why: "point the domain",
          path: "~/.config/cloudflare/token",
        },
      ],
    });
    await until(() => bridge.list().length === 1);
    const [r] = bridge.list();
    expect(r?.secrets).toEqual([
      { what: "Cloudflare DNS token", why: "point the domain", path: "~/.config/cloudflare/token" },
    ]);
    await expect(bridge.respond(r?.id ?? "", true, null, [], [])).rejects.toThrow(/each secret/);
    await bridge.respond(r?.id ?? "", true, null, [], ["made-up-token-123"]);
    await until(() => w.got.length === 1);
    expect(w.got[0]).toEqual({
      t: "answer",
      approve: true,
      allow: [],
      secrets: ["made-up-token-123"],
    });
  });

  it("drops the request when the window goes away, and refuses stale answers", async () => {
    const w = await window({
      via: "anumati",
      requester: "codex",
      commands: [{ cmd: "true", why: "" }],
    });
    await until(() => bridge.list().length === 1);
    const id = bridge.list()[0]?.id ?? "";
    w.s.destroy();
    await until(() => bridge.list().length === 0);
    await expect(bridge.respond(id, true, "pw", null)).rejects.toThrow(/already answered/);
  });

  it("denying sends no password; approving needs one", async () => {
    const w = await window({
      via: "anumati",
      requester: "claude",
      commands: [{ cmd: "true", why: "" }],
    });
    await until(() => bridge.list().length === 1);
    const id = bridge.list()[0]?.id ?? "";
    await expect(bridge.respond(id, true, null, null)).rejects.toThrow(/needs your password/);
    await bridge.respond(id, false, "ignored", null);
    await until(() => w.got.length === 1);
    expect(w.got[0]).toEqual({ t: "answer", approve: false, allow: [0] });
    expect(bridge.list()).toHaveLength(0);
  });

  it("the socket is yours alone", async () => {
    expect((await fs.stat(join(dir, "root.sock"))).mode & 0o777).toBe(0o600);
  });

  it("follows the race: the laptop answers first, the phone watches it run", async () => {
    const w = await window({
      id: "r9",
      via: "anumati",
      requester: "claude",
      reason: "postgres",
      commands: [
        { cmd: "pacman -S postgresql", why: "install", as: "root" },
        { cmd: "createdb t", why: "db", as: "user", cwd: "/home/u/p" },
      ],
    });
    await until(() => bridge.list().length === 1);
    const id = bridge.list()[0]?.id ?? "";
    expect(bridge.list()[0]?.commands).toEqual([
      { cmd: "pacman -S postgresql", why: "install", as: "root", cwd: null },
      { cmd: "createdb t", why: "db", as: "user", cwd: "/home/u/p" },
    ]);
    // Someone at the laptop types the password: the phone sees where.
    w.send({ t: "checking", by: "laptop" });
    await until(() => bridge.list()[0]?.state === "checking");
    expect(bridge.list()[0]?.by).toBe("laptop");
    await expect(bridge.respond(id, true, "pw", [0, 1])).rejects.toThrow(/on the laptop/);
    // It won: the phone follows each command.
    w.send({ t: "answered", by: "laptop", allow: [0] });
    await until(() => bridge.list()[0]?.state === "running");
    expect(bridge.list()[0]?.results).toEqual([
      { state: "waiting", exit: null },
      { state: "skipped", exit: null },
    ]);
    w.send({ t: "ran", index: 0, state: "ok", exit: 0 });
    await until(() => bridge.list()[0]?.results[0]?.state === "ok");
    expect(bridge.list()[0]?.results[0]).toEqual({ state: "ok", exit: 0 });
    await expect(bridge.respond(id, false, null, null)).rejects.toThrow(/already answered/);
    w.send({ t: "done", status: "completed", by: "laptop" });
    await until(() => bridge.list().length === 0);
    expect(w.got).toEqual([]); // the phone never answered
  });

  it("asks no password for commands that run as you", async () => {
    const w = await window({
      id: "r10",
      via: "anumati",
      requester: "claude",
      reason: "push",
      commands: [
        { cmd: "git push", why: "push", as: "user", cwd: "/home/u/p" },
        { cmd: "pacman -Syu", why: "update", as: "root" },
      ],
    });
    await until(() => bridge.list().length === 1);
    const id = bridge.list()[0]?.id ?? "";
    await bridge.respond(id, true, null, [0]);
    await until(() => w.got.length === 1);
    expect(w.got[0]).toEqual({ t: "answer", approve: true, allow: [0] });
    expect(bridge.list()[0]).toMatchObject({ state: "checking", by: "phone" });
    // With the root one ticked too, the password is needed.
    w.send({ t: "wrong", attempts: 1, by: "phone" });
    await until(() => bridge.list()[0]?.state === "wrong");
    await expect(bridge.respond(id, true, null, [0, 1])).rejects.toThrow(/password/);
  });
});

describe("an agent's questions (dvarapala's ask_user)", () => {
  const questions = [
    {
      question: "Which fruit?",
      header: "Fruit",
      multiSelect: false,
      options: [
        { label: "Mango (Recommended)", description: "sweet" },
        { label: "Guava", description: "" },
      ],
    },
    {
      question: "Which colours?",
      header: "Colours",
      multiSelect: true,
      options: [{ label: "Saffron" }, { label: "Indigo" }, { label: "Emerald" }],
    },
  ];

  it("keeps questions apart from root requests, and sends the phone's answers to the window", async () => {
    const w = await window({
      kind: "ask",
      id: "q1",
      requester: "Claude Code",
      reason: "",
      questions,
    });
    await until(() => bridge.listAsks().length === 1);
    expect(bridge.list()).toEqual([]);
    const [a] = bridge.listAsks();
    expect(a?.questions[1]).toMatchObject({ header: "Colours", multi: true });
    expect(a?.questions[1]?.options[0]).toEqual({ label: "Saffron", description: "" });
    await expect(
      bridge.answerAsk(a?.id ?? "", [
        { picks: [0, 1], text: null },
        { picks: [0], text: null },
      ]),
    ).rejects.toThrow(/pick one/);
    await expect(bridge.answerAsk(a?.id ?? "", [{ picks: [0], text: null }])).rejects.toThrow(
      /every question/,
    );
    const done = await bridge.answerAsk(a?.id ?? "", [
      { picks: [0], text: null },
      { picks: [0, 2], text: "and blue" },
    ]);
    expect(done.summary).toBe("Answered Claude Code: Which fruit?");
    await until(() => w.got.length === 1);
    expect(w.got[0]).toEqual({
      t: "answer",
      answers: [
        { picks: [0], text: null },
        { picks: [0, 2], text: "and blue" },
      ],
    });
    expect(bridge.listAsks()).toEqual([]);
    await expect(bridge.answerAsk(a?.id ?? "", null)).rejects.toThrow(/already answered/);
  });

  it("goes when it's answered on the laptop, and a dismissal says so", async () => {
    const w = await window({ kind: "ask", id: "q2", requester: "Codex", questions });
    await until(() => bridge.listAsks().length === 1);
    w.send({ t: "done", status: "answered", by: "laptop" });
    await until(() => bridge.listAsks().length === 0);
    expect(bridge.listAsks()).toEqual([]);

    const w2 = await window({ kind: "ask", id: "q3", requester: "Codex", questions });
    await until(() => bridge.listAsks().length === 1);
    const done = await bridge.answerAsk(bridge.listAsks()[0]?.id ?? "", null);
    expect(done.summary).toBe("Dismissed Codex's question");
    await until(() => w2.got.length === 1);
    expect(w2.got[0]).toEqual({ t: "answer", approve: false });
  });

  it("drops a question without options", async () => {
    await window({ kind: "ask", requester: "x", questions: [{ question: "?", options: [] }] });
    await new Promise((r) => setTimeout(r, 50));
    expect(bridge.listAsks()).toEqual([]);
  });
});
