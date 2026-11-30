/**
 * Root approvals from the phone.
 *
 * The windows that ask for root (dvarapala for agents' commands, pramana for
 * polkit) connect to ekatva-root.sock in your runtime directory and hand
 * over their request: newline-delimited JSON.
 *
 *   window → ekatva   {"t":"request","v":1,"id","via","requester","reason","commands":[{cmd,why}]}
 *   ekatva → window   {"t":"answer","approve":true,"allow":[0,2],"password":"…"}
 *   window → ekatva   {"t":"checking","by":"laptop"}  a password is being checked (by: where it was typed)
 *   window → ekatva   {"t":"wrong","attempts":1,"by":"phone"}   the password was wrong
 *   window → ekatva   {"t":"answered","by":"laptop","allow":[0,2]}   the first answer won: it runs
 *   window → ekatva   {"t":"ran","index":0,"state":"ok","exit":0}   one command's result
 *   window → ekatva   {"t":"done","status":"completed","by":"phone"}   it ended (here or on the phone)
 *
 * An agent's questions (dvarapala's ask_user) come the same way, kept apart
 * (they need no root, and the agents capability answers them):
 *
 *   window → ekatva   {"t":"request","v":1,"kind":"ask","id","requester","reason",
 *                      "questions":[{question,header,multiSelect,options:[{label,description}]}]}
 *   ekatva → window   {"t":"answer","answers":[{"picks":[0],"text":null}, …]}  (or "approve":false)
 *   window → ekatva   {"t":"done","status":"answered","by":"laptop"}
 *
 * The same request is open on the laptop and the phone; the first answer to
 * reach the window wins, and the phone follows the rest whoever answered.
 * Older windows send only "wrong" and "done" (and "done" as soon as it's
 * answered): the phone then sees it checking until it ends.
 *
 * ekatva never runs anything as root: the window checks the password and
 * runs what it showed, exactly as if you had typed it at the laptop. The
 * password passes through in memory only, once, and is never logged.
 */
import { randomBytes } from "node:crypto";
import { chmodSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { open as openFile } from "node:fs/promises";
import { createServer, type Server, type Socket } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import type { AgentAsk, AskAnswer, Done, RootRequest } from "@ekatva/protocol";
import { TRPCError } from "@trpc/server";

interface Pending extends RootRequest {
  socket: Socket;
  /** The window's own id for it (dvarapala's), to find its result later. */
  ext: string | null;
  /** The phone sent an answer (for windows that don't say who answered). */
  phoneTried: boolean;
}

/** How a finished request ended, from dvarapala's log and what ekatva saw. */
export interface RootHistoryEntry {
  id: string;
  requester: string;
  reason: string;
  at: number;
  /** completed · denied · timeout · auth_failed · failed … (dvarapala's words) */
  status: string;
  /** Who answered it: this phone (through ekatva), or the laptop's window. */
  where: "phone" | "laptop";
  commands: { cmd: string; decision: string; state: string; exitCode: number | null }[];
}

/** dvarapala's log of every request and how it ended. */
export const DVARAPALA_LOG = join(homedir(), ".local/state/dvarapala/requests.jsonl");

const MAX_LINE = 256 * 1024;

interface AskPending extends AgentAsk {
  socket: Socket;
}

/** An ask_user request's questions, checked and trimmed (dvarapala checks them too). */
export function questionsOf(raw: unknown): AgentAsk["questions"] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 4).flatMap((q) => {
    if (!q || typeof q !== "object") return [];
    const o = q as Record<string, unknown>;
    const options = (Array.isArray(o.options) ? o.options : [])
      .slice(0, 6)
      .filter((x) => x && typeof (x as { label?: unknown }).label === "string")
      .map((x) => ({
        label: String((x as { label: string }).label).slice(0, 120),
        description: String((x as { description?: unknown }).description ?? "").slice(0, 400),
      }));
    if (typeof o.question !== "string" || options.length < 2) return [];
    return [
      {
        question: o.question.slice(0, 600),
        header: String(o.header ?? "").slice(0, 30),
        multi: o.multiSelect === true,
        options,
      },
    ];
  });
}

export class RootBridge {
  private pending = new Map<string, Pending>();
  private listeners = new Set<(r: RootRequest[]) => void>();
  private asks = new Map<string, AskPending>();
  private askListeners = new Set<(a: AgentAsk[]) => void>();
  private server: Server | null = null;

  constructor(
    private readonly path: string,
    private readonly log: (m: string) => void = () => undefined,
    /** Tell the phone something needs it, even with the app closed (a push). */
    private readonly onNew: (r: RootRequest) => void = () => undefined,
    /** Where ekatva remembers which requests a phone answered (null: in memory only). */
    private readonly answersPath: string | null = null,
    private readonly logPath: string = DVARAPALA_LOG,
  ) {
    try {
      if (answersPath)
        for (const [k, v] of Object.entries(JSON.parse(readFileSync(answersPath, "utf8"))))
          this.answered.set(k, String(v));
    } catch {
      // none yet
    }
  }

  /** dvarapala's id → what the phone answered. */
  private answered = new Map<string, string>();

  private remember(ext: string, answer: string): void {
    this.answered.set(ext, answer);
    while (this.answered.size > 300)
      this.answered.delete(this.answered.keys().next().value as string);
    if (!this.answersPath) return;
    try {
      writeFileSync(this.answersPath, JSON.stringify(Object.fromEntries(this.answered)), {
        mode: 0o600,
      });
    } catch (e) {
      this.log(`can't remember a root answer: ${(e as Error).message}`);
    }
  }

  /** The latest finished requests, newest first (dvarapala's; pramana keeps none). */
  async history(limit = 30): Promise<RootHistoryEntry[]> {
    let text = "";
    try {
      const f = await openFile(this.logPath, "r");
      try {
        const size = (await f.stat()).size;
        const want = Math.min(size, 512 * 1024);
        const buf = Buffer.alloc(want);
        await f.read(buf, 0, want, size - want);
        text = buf.toString("utf8");
      } finally {
        await f.close();
      }
    } catch {
      return [];
    }
    const out: RootHistoryEntry[] = [];
    for (const line of text.split("\n").reverse()) {
      if (out.length >= limit) break;
      let e: Record<string, unknown>;
      try {
        e = JSON.parse(line);
      } catch {
        continue; // a cut-off first line, or noise
      }
      if (typeof e.id !== "string") continue;
      const cmds = Array.isArray(e.commands) ? (e.commands as Record<string, unknown>[]) : [];
      out.push({
        id: e.id,
        requester: String(e.requester ?? "unknown").slice(0, 200),
        reason: String(e.reason ?? "").slice(0, 2000),
        at: Math.round(Number(e.time ?? 0) * 1000),
        status: String(e.status ?? "unknown"),
        where: this.answered.has(e.id) ? "phone" : "laptop",
        commands: cmds.slice(0, 64).map((c) => ({
          cmd: String(c.cmd ?? ""),
          decision: String(c.decision ?? ""),
          state: String(c.state ?? ""),
          exitCode: typeof c.exit_code === "number" ? c.exit_code : null,
        })),
      });
    }
    return out;
  }

  async listen(): Promise<void> {
    rmSync(this.path, { force: true });
    this.server = createServer((socket) => this.accept(socket));
    const old = process.umask(0o177);
    try {
      await new Promise<void>((resolve, reject) => {
        this.server?.once("error", reject);
        this.server?.listen(this.path, () => resolve());
      });
    } finally {
      process.umask(old);
    }
    chmodSync(this.path, 0o600);
  }

  async close(): Promise<void> {
    for (const p of this.pending.values()) p.socket.destroy();
    this.pending.clear();
    for (const a of this.asks.values()) a.socket.destroy();
    this.asks.clear();
    await new Promise<void>((r) => (this.server ? this.server.close(() => r()) : r()));
    rmSync(this.path, { force: true });
  }

  private accept(socket: Socket): void {
    let buf = "";
    let id: string | null = null;
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      buf += chunk;
      if (buf.length > MAX_LINE) {
        socket.destroy();
        return;
      }
      for (let nl = buf.indexOf("\n"); nl >= 0; nl = buf.indexOf("\n")) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(line);
        } catch {
          continue;
        }
        if (msg.t === "request" && id === null)
          id = msg.kind === "ask" ? this.addAsk(msg, socket) : this.add(msg, socket);
        else if (id && this.asks.has(id)) {
          if (msg.t === "done") {
            this.removeAsk(id);
            socket.end();
          }
        } else if (id) this.event(id, msg, socket);
      }
    });
    const gone = () => {
      if (id) {
        this.remove(id);
        this.removeAsk(id);
      }
    };
    socket.on("close", gone);
    socket.on("error", gone);
  }

  private event(id: string, msg: Record<string, unknown>, socket: Socket): void {
    const r = this.pending.get(id);
    const by = msg.by === "phone" || msg.by === "laptop" ? msg.by : null;
    if (msg.t === "checking") this.update(id, { state: "checking", by });
    else if (msg.t === "wrong")
      this.update(id, { state: "wrong", attempts: Number(msg.attempts) || 1, by });
    else if (msg.t === "answered" && r) {
      const allow = new Set(
        Array.isArray(msg.allow) ? msg.allow.filter((i) => Number.isInteger(i)) : [],
      );
      this.update(id, {
        state: "running",
        by,
        results: r.commands.map((_, i) => ({
          state: allow.has(i) ? "waiting" : "skipped",
          exit: null,
        })),
      });
    } else if (msg.t === "ran" && r) {
      const i = Number(msg.index);
      const state = ["running", "ok", "failed", "skipped"].includes(String(msg.state))
        ? (String(msg.state) as "running" | "ok" | "failed" | "skipped")
        : null;
      if (!state || !Number.isInteger(i) || !r.results[i]) return;
      const results = r.results.map((x, k) =>
        k === i ? { state, exit: typeof msg.exit === "number" ? msg.exit : null } : x,
      );
      this.update(id, { results });
    } else if (msg.t === "done") {
      const who = by ?? (r?.phoneTried ? "phone" : "laptop");
      if (r?.ext && who === "phone") this.remember(r.ext, String(msg.status ?? "done"));
      this.remove(id);
      socket.end();
    }
  }

  private add(msg: Record<string, unknown>, socket: Socket): string | null {
    const commands = Array.isArray(msg.commands)
      ? (msg.commands as { cmd?: unknown; why?: unknown; as?: unknown; cwd?: unknown }[])
          .filter((c) => typeof c?.cmd === "string")
          .slice(0, 64)
          .map((c) => ({
            cmd: String(c.cmd),
            why: String(c.why ?? ""),
            as: c.as === "user" ? ("user" as const) : ("root" as const),
            cwd: c.as === "user" && typeof c.cwd === "string" ? c.cwd.slice(0, 1024) : null,
          }))
      : [];
    const via = msg.via === "polkit" ? "polkit" : "anumati";
    if (!commands.length && via === "anumati") {
      socket.destroy();
      return null;
    }
    // Our own id: the window's can't collide with or address another's.
    const id = randomBytes(8).toString("hex");
    const r: Pending = {
      id,
      via,
      requester: String(msg.requester ?? "unknown").slice(0, 200),
      reason: String(msg.reason ?? "").slice(0, 2000),
      commands,
      at: Date.now(),
      state: "waiting",
      attempts: 0,
      by: null,
      results: [],
      socket,
      ext: typeof msg.id === "string" ? msg.id.slice(0, 100) : null,
      phoneTried: false,
    };
    this.pending.set(id, r);
    this.log(`root request from ${r.requester} (${r.via}): waiting on the laptop and the phone`);
    this.emit();
    this.onNew(this.view(r));
    return id;
  }

  private addAsk(msg: Record<string, unknown>, socket: Socket): string | null {
    const questions = questionsOf(msg.questions);
    if (!questions.length) {
      socket.destroy();
      return null;
    }
    const id = randomBytes(8).toString("hex");
    const a: AskPending = {
      id,
      requester: String(msg.requester ?? "An agent").slice(0, 200) || "An agent",
      reason: String(msg.reason ?? "").slice(0, 2000),
      questions,
      at: Date.now(),
      socket,
    };
    this.asks.set(id, a);
    this.log(`a question from ${a.requester}: waiting on the laptop and the phone`);
    this.emitAsks();
    return id;
  }

  private removeAsk(id: string): void {
    if (this.asks.delete(id)) this.emitAsks();
  }

  listAsks(): AgentAsk[] {
    return [...this.asks.values()].map(({ socket: _s, ...a }) => ({
      ...a,
      questions: a.questions.map((q) => ({ ...q, options: q.options.map((o) => ({ ...o })) })),
    }));
  }

  /** Called with the open questions whenever they change; returns a function that stops it. */
  watchAsks(cb: (a: AgentAsk[]) => void): () => void {
    this.askListeners.add(cb);
    return () => this.askListeners.delete(cb);
  }

  private emitAsks(): void {
    const l = this.listAsks();
    for (const cb of this.askListeners) cb(l);
  }

  askChanges(signal: AbortSignal | undefined): AsyncGenerator<AgentAsk[]> {
    return follow(this.askListeners, () => this.listAsks(), signal);
  }

  /** Your answers (one per question), or null to dismiss: the window takes the first answer. */
  async answerAsk(id: string, answers: AskAnswer[] | null): Promise<Done<null>> {
    const a = this.asks.get(id);
    if (!a)
      throw new TRPCError({ code: "NOT_FOUND", message: "that question was already answered" });
    if (answers) {
      if (answers.length !== a.questions.length)
        throw new TRPCError({ code: "BAD_REQUEST", message: "answer every question" });
      answers.forEach((x, i) => {
        const q = a.questions[i];
        const picks = x.picks.filter((k) => k >= 0 && k < (q?.options.length ?? 0));
        if (!picks.length && !x.text?.trim())
          throw new TRPCError({ code: "BAD_REQUEST", message: "answer every question" });
        if (!q?.multi && picks.length > 1)
          throw new TRPCError({ code: "BAD_REQUEST", message: "pick one option there" });
      });
    }
    const line = answers
      ? { t: "answer", answers: answers.map((x) => ({ picks: x.picks, text: x.text })) }
      : { t: "answer", approve: false };
    a.socket.write(`${JSON.stringify(line)}\n`);
    // The window answers "done" and closes; until then nobody can answer twice.
    this.removeAsk(id);
    const first = a.questions[0]?.question ?? "";
    return {
      value: null,
      summary: answers
        ? `Answered ${a.requester}: ${first.length > 60 ? `${first.slice(0, 58)}…` : first}`
        : `Dismissed ${a.requester}'s question`,
    };
  }

  private update(id: string, change: Partial<RootRequest>): void {
    const r = this.pending.get(id);
    if (!r) return;
    Object.assign(r, change);
    this.emit();
  }

  private remove(id: string): void {
    if (this.pending.delete(id)) this.emit();
  }

  private view(p: Pending): RootRequest {
    const { socket: _s, ext, phoneTried: _p, ...r } = p;
    return {
      ...r,
      ref: ext,
      commands: r.commands.map((c) => ({ ...c })),
      results: r.results.map((x) => ({ ...x })),
    };
  }

  list(): RootRequest[] {
    return [...this.pending.values()].map((p) => this.view(p));
  }

  /** Called with the waiting requests whenever they change; returns a function that stops it. */
  watch(cb: (r: RootRequest[]) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emit(): void {
    const l = this.list();
    for (const cb of this.listeners) cb(l);
  }

  changes(signal: AbortSignal | undefined): AsyncGenerator<RootRequest[]> {
    return follow(this.listeners, () => this.list(), signal);
  }

  async respond(
    id: string,
    approve: boolean,
    password: string | null,
    allow: number[] | null,
  ): Promise<Done<null>> {
    const r = this.pending.get(id);
    if (!r)
      throw new TRPCError({ code: "NOT_FOUND", message: "that request was already answered" });
    if (r.state === "checking")
      throw new TRPCError({
        code: "CONFLICT",
        message:
          r.by === "laptop" ? "it's being answered on the laptop" : "already checking an answer",
      });
    if (r.state === "running")
      throw new TRPCError({
        code: "CONFLICT",
        message: `it was already answered on the ${r.by === "phone" ? "phone" : "laptop"}`,
      });
    const n = r.commands.length;
    const chosen = (allow ?? r.commands.map((_, i) => i)).filter((i) => i >= 0 && i < n);
    // Only root needs the password: commands that run as you are a click (as on the laptop).
    const needsPassword = r.via === "polkit" || chosen.some((i) => r.commands[i]?.as !== "user");
    if (approve && needsPassword && !password)
      throw new TRPCError({ code: "BAD_REQUEST", message: "approving needs your password" });
    if (approve && r.via === "anumati" && !chosen.length)
      throw new TRPCError({ code: "BAD_REQUEST", message: "choose at least one command" });
    const line = JSON.stringify({
      t: "answer",
      approve,
      allow: chosen,
      ...(approve && needsPassword ? { password } : {}),
    });
    r.socket.write(`${line}\n`);
    r.phoneTried = true;
    if (approve) this.update(id, { state: "checking", by: "phone" });
    else {
      if (r.ext) this.remember(r.ext, "denied");
      this.remove(id);
    }
    const what =
      r.via === "polkit" ? "admin rights" : `${chosen.length} of ${n} command${n === 1 ? "" : "s"}`;
    return {
      value: null,
      summary: approve ? `Approved ${what} for ${r.requester}` : `Denied root for ${r.requester}`,
    };
  }
}

/** Each change of a list, starting with it as it is, until `signal` aborts. */
async function* follow<T>(
  listeners: Set<(l: T) => void>,
  now: () => T,
  signal: AbortSignal | undefined,
): AsyncGenerator<T> {
  const queue: T[] = [now()];
  let wake: (() => void) | null = null;
  const cb = (l: T) => {
    queue.push(l);
    wake?.();
  };
  listeners.add(cb);
  try {
    while (!signal?.aborted) {
      const next = queue.shift();
      if (next !== undefined) {
        yield next;
        continue;
      }
      await new Promise<void>((res) => {
        wake = res;
        signal?.addEventListener("abort", () => res(), { once: true });
      });
    }
  } finally {
    listeners.delete(cb);
  }
}
