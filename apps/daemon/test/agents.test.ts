import { execFileSync } from "node:child_process";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { expand } from "../src/paths.js";
import { AgentsService, tmuxOn, withAttachments } from "../src/services/agents.js";

// A private tmux server, never the user's sessions.
const socket = `ekatva-test-${process.pid}`;
const run = tmuxOn(socket);
let dir: string;
let agents: AgentsService;

// Run by a copy of bash named "claude", so tmux sees the command "claude" as it does the real one.
const FAKE_CLAUDE = `
printf '● Running the tests.\\n\\n'
printf ' Bash command\\n\\n   pnpm test\\n\\n Do you want to proceed?\\n'
printf ' ❯ 1. Yes\\n   2. Yes, and do not ask again\\n   3. No (esc)\\n'
read -r key
printf '\\n● chose %s\\n' "$key"
IFS= read -r line
printf '● got reply: %s\\n' "$line"
sleep 60
`;

const wait = async (f: () => Promise<boolean>) => {
  for (let i = 0; i < 150 && !(await f()); i++) await new Promise((r) => setTimeout(r, 100));
};

beforeAll(async () => {
  dir = await fs.mkdtemp(join(tmpdir(), "ekatva-agents-"));
  await fs.mkdir(join(dir, "bin"));
  await fs.copyFile("/usr/bin/bash", join(dir, "bin/claude"));
  await fs.chmod(join(dir, "bin/claude"), 0o755);
  await fs.writeFile(join(dir, "fake.sh"), FAKE_CLAUDE);
  await fs.mkdir(join(dir, "proj"));
  execFileSync("tmux", [
    "-L",
    socket,
    "-f",
    "/dev/null",
    "new-session",
    "-d",
    "-s",
    "Aura",
    "-x",
    "120",
    "-y",
    "30",
    "-c",
    join(dir, "proj"),
    join(dir, "bin/claude"),
    join(dir, "fake.sh"),
  ]);
  agents = new AgentsService(run, []);
  await wait(async () => (await agents.list())[0]?.state === "waiting");
});
afterAll(async () => {
  agents.shutdown();
  try {
    execFileSync("tmux", ["-L", socket, "kill-server"]);
  } catch {}
  await fs.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

describe("agents in tmux", () => {
  it("finds the session and reads its question", async () => {
    const [s] = await agents.list();
    expect(s).toMatchObject({ session: "Aura", agent: "claude", state: "waiting" });
    expect(s?.question?.text).toBe("Do you want to proceed?");
    expect(s?.question?.options).toHaveLength(3);
  });

  it("refuses an answer to a question it no longer shows", async () => {
    const [s] = await agents.list();
    await expect(agents.answer(s!.id, "1", "stale-hash")).rejects.toThrow(/something else/);
    await expect(agents.answer(s!.id, "9", s!.question!.hash)).rejects.toThrow(
      /not one of the options/,
    );
  });

  it("answers by sending the option's key, then replies with paste", async () => {
    const [s] = await agents.list();
    const d = await agents.answer(s!.id, "2", s!.question!.hash);
    expect(d.summary).toMatch(/Answered "Yes, and do not ask again" in Aura/);
    // `read` needs Enter after the key in this fake; real Claude takes the key alone.
    await run(["send-keys", "-t", s!.id, "Enter"]);
    await wait(async () => (await agents.tail(s!.id, 20)).includes("chose 2"));
    expect(await agents.tail(s!.id, 20)).toContain("chose 2");
    await agents.reply(s!.id, "run only the unit tests");
    await wait(async () => (await agents.tail(s!.id, 20)).includes("got reply"));
    expect(await agents.tail(s!.id, 20)).toContain("got reply: run only the unit tests");
  });

  it("starts sessions only in known projects", async () => {
    await expect(agents.start("/etc", null, "claude")).rejects.toThrow(
      /isn't one of your projects/,
    );
    const projects = await agents.projects();
    expect(projects.map((p) => p.name)).toContain("proj");
  });
});

describe("starting a session that asks first", () => {
  // A pretend Claude that asks whether to trust the folder (a menu with no
  // numbers, answered with the arrow keys), then shows its input box. It's
  // a copy of bash named "claude" (so tmux sees "claude"), running this as
  // its rc file.
  // A pretend Claude: its trust menu redraws its cursor as it moves, and (like the
  // real one, 2026-11-30) drops a key that comes while it's still drawing.
  const TRUSTING = `
draw() {
  printf '\\e[H\\e[2J Accessing workspace:\\n\\n Quick safety check: Is this a project you trust?\\n\\n'
  if [[ $pos == 0 ]]; then printf ' ❯ No, exit\\n   Yes, I trust this folder\\n'
  else printf '   No, exit\\n ❯ Yes, I trust this folder\\n'; fi
  printf '\\n Enter to confirm · Esc to cancel\\n'
}
pos=0
draw
sleep 0.3
while IFS= read -rsn1 -t 0.01 k; do :; done
while IFS= read -rsn1 k; do
  if [[ $k == $'\\e' ]]; then read -rsn2 r; [[ $r == '[B' ]] && pos=1; [[ $r == '[A' ]] && pos=0; draw
  elif [[ -z $k ]]; then break; fi
done
[[ $pos == 0 ]] && { echo 'did not start: not trusted'; exit 0; }
printf '────────────────────────────────────────\\n❯ \\e[2mTry "fix typecheck errors"\\e[0m\\n────────────────────────────────────────\\n'
while IFS= read -r line; do
  if [[ $line == "/rename "* ]]; then printf '● renamed to: %s\\n' "\${line#/rename }"
    printf '────────────────────────────────────────\\n❯ \\n────────────────────────────────────────\\n'
  else break; fi
done
printf '● got prompt: %s\\n' "$line"
sleep 60
exit 0
`;
  let svc: AgentsService;
  const screenOf = (id: string) => run(["capture-pane", "-p", "-t", id]);

  beforeAll(async () => {
    await fs.mkdir(join(dir, "fakebin"));
    await fs.mkdir(join(dir, "home"));
    await fs.copyFile("/usr/bin/bash", join(dir, "fakebin/claude"));
    await fs.chmod(join(dir, "fakebin/claude"), 0o755);
    await fs.writeFile(join(dir, "home/.bashrc"), TRUSTING);
    // New sessions get a plain bash that finds the pretend claude.
    await run([
      "set",
      "-g",
      "default-command",
      `env HOME=${join(dir, "home")} PATH=${join(dir, "fakebin")}:/usr/bin:/bin bash --norc --noprofile`,
    ]);
    svc = new AgentsService(run, [], Date.now, 50);
  });

  const started = async () => {
    const s = (await svc.start(join(dir, "proj"), "hello there", "claude")).value;
    let q: Awaited<ReturnType<AgentsService["list"]>>[number] | undefined;
    await wait(async () => {
      q = (await svc.list()).find((x) => x.id === s.id && !!x.question);
      return !!q;
    });
    return q!;
  };

  it("shows the question on the phone, and types the prompt only after Yes", async () => {
    const s = await started();
    expect(s.question?.options.map((o) => o.label)).toEqual([
      "No, exit",
      "Yes, I trust this folder",
    ]);
    // A clean screen: the command that started it was cleared away.
    expect(await screenOf(s.id)).not.toContain("clear &&");
    // Asking: nothing typed (an Enter would have answered "No, exit").
    await new Promise((r) => setTimeout(r, 400));
    expect(await screenOf(s.id)).not.toContain("hello there");
    await svc.answer(s.id, "2", s.question!.hash);
    await wait(async () => (await screenOf(s.id)).includes("● got prompt: hello there"));
    expect(await screenOf(s.id)).toContain("● got prompt: hello there");
  });

  it("trusting the folder as you start it answers that question for you, under your name for it", async () => {
    const s = (
      await svc.start(join(dir, "proj"), "hello there", "claude", { name: "my fix", trust: true })
    ).value;
    expect(s.session).toBe("my_fix");
    // The phone never sees the question the laptop answers for you.
    let asked = false;
    await wait(async () => {
      if ((await svc.list()).find((x) => x.id === s.id)?.question) asked = true;
      return (await screenOf(s.id)).includes("● got prompt: hello there");
    });
    expect(asked).toBe(false);
    // Your own name went to Claude first (its /rename), the prompt after it.
    const screen = await screenOf(s.id);
    expect(screen).toContain("● renamed to: my fix");
    expect(screen.indexOf("renamed to")).toBeLessThan(screen.indexOf("got prompt"));
    expect(await screenOf(s.id)).toContain("● got prompt: hello there");
  });

  it("after No, types nothing into the shell it leaves", async () => {
    const s = await started();
    await svc.answer(s.id, "1", s.question!.hash);
    await wait(async () => (await screenOf(s.id)).includes("did not start"));
    await new Promise((r) => setTimeout(r, 400));
    expect(await screenOf(s.id)).not.toContain("hello there");
  });
});

describe("files attached on the phone", () => {
  it("names them in full after your words, and refuses anything not uploaded from the phone", () => {
    const up = `${expand("~/.cache/ekatva/uploads")}/2026-12-01`;
    expect(
      withAttachments("what's wrong here?", ["~/.cache/ekatva/uploads/2026-12-01/shot.png"]),
    ).toBe(`what's wrong here?\n\n[Attached from the phone: ${up}/shot.png]`);
    expect(withAttachments("", [`${up}/a.pdf`, `${up}/b.log`])).toBe(
      `[Attached from the phone: ${up}/a.pdf, ${up}/b.log]`,
    );
    expect(() => withAttachments("x", ["~/.ssh/id_ed25519"])).toThrow(/wasn't uploaded/);
    expect(() => withAttachments("x", ["~/.cache/ekatva/uploads/../../.ssh/id"])).toThrow(
      /wasn't uploaded/,
    );
    expect(() => withAttachments("  ", [])).toThrow(/say something/);
  });
});
