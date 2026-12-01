/**
 * sangam's merge requests on the phone: `ekatva sangam-ask` against a real
 * RootBridge on throwaway paths, with a folder like sangam's popup's. No
 * GitHub, no real socket, no phone.
 */
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sangamAsk } from "../src/sangamAsk.js";
import { mergeOf, RootBridge } from "../src/services/root.js";

const PR = {
  repo: "example/playground",
  number: 7,
  title: "Docs: explain the merge panel",
  url: "https://github.com/example/playground/pull/7",
  head: "docs/merge-panel",
  base: "main",
  method: "merge",
  auto: false,
  deleteBranch: true,
  commits: 2,
  latest: { sha: "a1f3c9e", headline: "Fix two typos", author: "test-bot", at: 1_700_000_000_000 },
  checks: [
    { name: "lint", state: "ok", seconds: 18, url: "https://example.com/run/1" },
    { name: "test", state: "no", seconds: 102, url: "javascript:alert(1)" },
  ],
  review: { state: "ok", text: "Review: approved" },
  conflicts: { state: "ok", text: "No conflicts" },
  ready: false,
  whyNot: "1 check failed",
};

async function setup() {
  const dir = await fs.mkdtemp(join(tmpdir(), "ekatva-sg-"));
  const ask = join(dir, "ask");
  await fs.mkdir(ask);
  await fs.writeFile(join(ask, "phone.json"), JSON.stringify(PR));
  await fs.writeFile(join(ask, "who"), "Claude Code");
  await fs.writeFile(join(ask, "why"), "merge the docs PR");
  await fs.writeFile(join(ask, "since"), String(Math.floor(Date.now() / 1000)));
  const sock = join(dir, "root.sock");
  const bridge = new RootBridge(
    sock,
    () => undefined,
    () => undefined,
    null,
    join(dir, "log"),
  );
  await bridge.listen();
  const waiting = async () => {
    for (let i = 0; i < 200 && !bridge.listMerges().length; i++)
      await new Promise((r) => setTimeout(r, 10));
    return bridge.listMerges();
  };
  return { dir, ask, sock, bridge, waiting };
}

describe("mergeOf: what the phone is shown, checked", () => {
  it("keeps the PR, drops links that aren't https", () => {
    const m = mergeOf({ requester: "Claude Code", pr: PR });
    expect(m?.repo).toBe("example/playground");
    expect(m?.checks.map((c) => c.url)).toEqual(["https://example.com/run/1", null]);
    expect(m?.latest?.sha).toBe("a1f3c9e");
  });

  it("refuses something that isn't a PR", () => {
    expect(mergeOf({ pr: { ...PR, repo: "not a repo" } })).toBeNull();
    expect(mergeOf({ pr: { ...PR, method: "force-push" } })).toBeNull();
    expect(mergeOf(null)).toBeNull();
  });
});

describe("ekatva sangam-ask", () => {
  it("shows it on the phone; the phone's squash goes into the folder as the popup would", async () => {
    const { ask, sock, bridge, waiting } = await setup();
    const done = sangamAsk(ask, sock);
    const [m] = await waiting();
    expect(m?.head).toBe("docs/merge-panel");
    expect(m?.requester).toBe("Claude Code");
    await bridge.answerMerge(m?.id ?? "", true, "squash");
    expect(await done).toBe(0);
    expect((await fs.readFile(join(ask, "answer"), "utf8")).trim()).toBe("yes");
    expect((await fs.readFile(join(ask, "method"), "utf8")).trim()).toBe("squash");
    expect(bridge.listMerges()).toEqual([]);
    await bridge.close();
  });

  it("a retry (the link dropped as it went) is told how it was answered", async () => {
    const { ask, sock, bridge, waiting } = await setup();
    const done = sangamAsk(ask, sock);
    const [m] = await waiting();
    await bridge.answerMerge(m?.id ?? "", true, "squash");
    await done;
    await expect(bridge.answerMerge(m?.id ?? "", true, "squash")).rejects.toThrow(
      /Already answered: approved on the phone/,
    );
    await bridge.close();
  });

  it("a helper gone before it said: not reported as approved", async () => {
    const { dir, bridge } = await setup();
    const { connect } = await import("node:net");
    const s = connect(join(dir, "root.sock"));
    await new Promise((r) => s.once("connect", r));
    s.write(`${JSON.stringify({ t: "request", v: 1, kind: "merge", requester: "x", pr: PR })}\n`);
    for (let i = 0; i < 100 && !bridge.listMerges().length; i++)
      await new Promise((r) => setTimeout(r, 10));
    const id = bridge.listMerges()[0]?.id ?? "";
    // The helper dies as the answer goes.
    s.on("data", () => s.destroy());
    await expect(bridge.answerMerge(id, true, "merge")).rejects.toThrow(/isn't known/);
    await bridge.close();
  });

  it("the daemon restarting while it waits: asked again, still answerable on the phone", async () => {
    const { ask, sock, bridge, waiting } = await setup();
    const done = sangamAsk(ask, sock);
    await waiting();
    await bridge.close();
    // Back a moment later, on the same socket.
    const again = new RootBridge(
      sock,
      () => undefined,
      () => undefined,
      null,
      join(ask, "..", "log2"),
    );
    await again.listen();
    for (let i = 0; i < 400 && !again.listMerges().length; i++)
      await new Promise((r) => setTimeout(r, 10));
    const [m] = again.listMerges();
    expect(m?.repo).toBe("example/playground");
    await again.answerMerge(m?.id ?? "", true, "squash");
    expect(await done).toBe(0);
    expect((await fs.readFile(join(ask, "answer"), "utf8")).trim()).toBe("yes");
    await again.close();
  }, 15_000);

  it("a no from the phone is a no, with no method", async () => {
    const { ask, sock, bridge, waiting } = await setup();
    const done = sangamAsk(ask, sock);
    const [m] = await waiting();
    await bridge.answerMerge(m?.id ?? "", false, null);
    await done;
    expect((await fs.readFile(join(ask, "answer"), "utf8")).trim()).toBe("no");
    await expect(fs.access(join(ask, "method"))).rejects.toThrow();
    await bridge.close();
  });

  it("answered on the laptop: the phone's sheet goes", async () => {
    const { ask, sock, bridge, waiting } = await setup();
    const done = sangamAsk(ask, sock);
    await waiting();
    await fs.mkdir(join(ask, "claimed"));
    await fs.writeFile(join(ask, "answer"), "yes\n");
    await done;
    for (let i = 0; i < 100 && bridge.listMerges().length; i++)
      await new Promise((r) => setTimeout(r, 10));
    expect(bridge.listMerges()).toEqual([]);
    await bridge.close();
  });

  it("without the daemon it says so (3), so sangam doesn't wait for the phone", async () => {
    const { ask, dir, bridge } = await setup();
    expect(await sangamAsk(ask, join(dir, "nothing.sock"))).toBe(3);
    // A socket file nobody listens on: the same.
    await fs.writeFile(join(dir, "dead.sock"), "");
    expect(await sangamAsk(ask, join(dir, "dead.sock"))).toBe(3);
    await bridge.close();
  });

  it("the laptop answered first: the phone's answer is late, and changes nothing", async () => {
    const { ask, sock, bridge, waiting } = await setup();
    const done = sangamAsk(ask, sock);
    const [m] = await waiting();
    // The popup took the claim a moment before (its answer not written yet).
    await fs.mkdir(join(ask, "claimed"));
    await expect(bridge.answerMerge(m?.id ?? "", true, "squash")).rejects.toThrow(
      /already answered/,
    );
    await done;
    await expect(fs.access(join(ask, "answer"))).rejects.toThrow();
    await expect(fs.access(join(ask, "method"))).rejects.toThrow();
    await bridge.close();
  });

  it("expired: it stops waiting and the phone's sheet goes, even if sangam died", async () => {
    const { ask, sock, bridge, waiting } = await setup();
    await fs.writeFile(join(ask, "since"), String(Math.floor(Date.now() / 1000) - 601));
    const done = sangamAsk(ask, sock, 50);
    await waiting();
    expect(await done).toBe(0);
    for (let i = 0; i < 100 && bridge.listMerges().length; i++)
      await new Promise((r) => setTimeout(r, 10));
    expect(bridge.listMerges()).toEqual([]);
    await bridge.close();
  });
});

describe("comments and reviews on the phone", () => {
  const COMMENT = {
    kind: "comment",
    repo: "example/playground",
    number: 7,
    title: "Docs: explain the merge panel",
    url: "https://github.com/example/playground/pull/7",
    head: "docs/merge-panel",
    base: "main",
    text: "Looks good to me.",
    notify: ["test-author"],
  };

  it("a comment needs no method, keeps its text and who's notified", () => {
    const m = mergeOf({ requester: "Claude Code", pr: COMMENT });
    expect(m?.kind).toBe("comment");
    expect(m?.text).toBe("Looks good to me.");
    expect(m?.notify).toEqual(["test-author"]);
  });

  it("a review must say what it is", () => {
    expect(mergeOf({ pr: { ...COMMENT, kind: "review" } })).toBeNull();
    expect(mergeOf({ pr: { ...COMMENT, kind: "review", event: "approve" } })?.event).toBe(
      "approve",
    );
  });

  it("edited on the phone: the edited text goes into the folder, as the popup's edit", async () => {
    const { ask, sock, bridge, waiting } = await setup();
    await fs.writeFile(join(ask, "phone.json"), JSON.stringify(COMMENT));
    const done = sangamAsk(ask, sock);
    const [m] = await waiting();
    expect(m?.kind).toBe("comment");
    await bridge.answerMerge(m?.id ?? "", true, null, "Looks good, thanks!");
    await done;
    expect((await fs.readFile(join(ask, "answer"), "utf8")).trim()).toBe("yes");
    expect(await fs.readFile(join(ask, "text"), "utf8")).toBe("Looks good, thanks!");
    await expect(fs.access(join(ask, "method"))).rejects.toThrow();
    await bridge.close();
  });

  it("approved on the phone unedited: the original is posted, not the popup's unsaved edit", async () => {
    const { ask, sock, bridge, waiting } = await setup();
    await fs.writeFile(join(ask, "phone.json"), JSON.stringify(COMMENT));
    await fs.writeFile(join(ask, "orig"), "Looks good to me.");
    // Edited in the laptop's popup (saved there, popup still open)…
    await fs.writeFile(join(ask, "text"), "Something else entirely");
    const done = sangamAsk(ask, sock);
    const [m] = await waiting();
    // …then approved on the phone, which showed the original.
    await bridge.answerMerge(m?.id ?? "", true, null);
    await done;
    expect(await fs.readFile(join(ask, "text"), "utf8")).toBe("Looks good to me.");
    await bridge.close();
  });

  it("an empty comment can't be approved", async () => {
    const { ask, sock, bridge, waiting } = await setup();
    await fs.writeFile(join(ask, "phone.json"), JSON.stringify(COMMENT));
    const done = sangamAsk(ask, sock);
    const [m] = await waiting();
    await expect(bridge.answerMerge(m?.id ?? "", true, null, "   ")).rejects.toThrow(/empty/);
    await fs.writeFile(join(ask, "answer"), "no\n");
    await done;
    await bridge.close();
  });
});
