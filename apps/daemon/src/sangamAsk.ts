/**
 * `ekatva sangam-ask <dir>`: an agent's merge, comment or review request from
 * sangam, on the phone too (2026-12-01).
 *
 * sangam asks in a folder of its own (its popup's): `phone.json` holds what
 * the phone shows (the PR, its branches, the latest commit, every check),
 * `since` when it was asked. This hands it to the daemon over the same socket
 * dvarapala uses (ekatva-root.sock, 0600), then waits for whichever answers
 * first. The first answer is whoever makes the folder's `claimed` (mkdir: one
 * of them only), the popup, sangam (the request expired) or this:
 *
 * - the phone: with the claim, its answer goes into the folder whole:
 *   `method` (how to merge, when the phone chose another), `text` (a comment
 *   or review as the phone showed it: edited there, or the original, never
 *   an edit made meanwhile in the popup), then `answer` (yes or no), which
 *   sangam waits for. The daemon is told "took", or "late" when the laptop
 *   had the claim, and the phone says so.
 * - the laptop (the popup has the claim), or the folder going (sangam is
 *   done or gave up), or the request expiring: the daemon is told, and the
 *   phone's sheet goes.
 *
 * Exits 0 once it's over, 2 for a folder that isn't a request, and 3 when
 * the daemon isn't there to ask (sangam then doesn't wait for the phone).
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { connect } from "node:net";
import { dirname, join } from "node:path";
import { socketPath } from "./paths.js";

/** sangam's popup expires after this many seconds (its ASK_TIMEOUT). */
const ASK_TIMEOUT = 600;
/** After the expiry, a little more before giving up (sangam's own clock may lag). */
const GRACE_MS = 15_000;
/** How soon to ask the daemon again after it went away. */
const RECONNECT_MS = 2_000;

const read = (file: string): string => {
  try {
    return readFileSync(file, "utf8").trim();
  } catch {
    return "";
  }
};

/** A file exactly as it is (no trimming), or null. */
const readRaw = (file: string): string | null => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
};

const answered = (dir: string): boolean => {
  try {
    return statSync(join(dir, "answer")).size > 0;
  } catch {
    return false;
  }
};

/** Takes the first answer: true when nobody (the popup, sangam) had it. */
const claim = (dir: string): boolean => {
  try {
    mkdirSync(join(dir, "claimed"));
    return true;
  } catch {
    return false;
  }
};

/** Someone else answered: the popup took the claim (or, an older one, wrote its answer). */
const takenElsewhere = (dir: string, mine: boolean): boolean =>
  !mine && (existsSync(join(dir, "claimed")) || answered(dir));

/** Writes a file of the folder the way the popup does: whole, or not at all. */
const put = (dir: string, name: string, text: string) => {
  const tmp = join(dir, `.${name}.ekatva`);
  writeFileSync(tmp, `${text}\n`, { mode: 0o600 });
  renameSync(tmp, join(dir, name));
};

/** Writes a text file of the folder exactly as given (no newline added). */
const putRaw = (dir: string, name: string, text: string) => {
  const tmp = join(dir, `.${name}.ekatva`);
  writeFileSync(tmp, text, { mode: 0o600 });
  renameSync(tmp, join(dir, name));
};

export async function sangamAsk(
  dir: string | undefined,
  rootSocket?: string,
  graceMs = GRACE_MS,
): Promise<number> {
  if (!dir || !existsSync(join(dir, "phone.json"))) return 2;
  let pr: unknown;
  try {
    pr = JSON.parse(readFileSync(join(dir, "phone.json"), "utf8"));
  } catch {
    return 2;
  }
  const since = Number(read(join(dir, "since"))) || Math.floor(Date.now() / 1000);
  const expiresAt = (since + ASK_TIMEOUT) * 1000;
  const request = {
    t: "request",
    v: 1,
    kind: "merge",
    requester: read(join(dir, "who")) || "An agent",
    reason: read(join(dir, "why")),
    expiresAt,
    pr,
  };
  const path = rootSocket ?? join(dirname(socketPath()), "ekatva-root.sock");
  if (!existsSync(path)) return 3;

  const folder: string = dir;
  return new Promise<number>((resolve) => {
    let socket = connect(path);
    let finished = false;
    let connected = false;
    let mine = false;
    let buf = "";
    const end = (by: "phone" | "laptop" | null, status: string) => {
      if (finished) return;
      finished = true;
      clearInterval(poll);
      clearTimeout(expiry);
      clearTimeout(retry);
      if (by && connected && !socket.destroyed)
        socket.write(`${JSON.stringify({ t: "done", status, by })}\n`);
      socket.end();
      resolve(connected ? 0 : 3);
    };
    // The laptop answered (the popup has the claim), or sangam is done with the folder.
    const poll = setInterval(() => {
      if (!existsSync(folder)) end("laptop", "ended");
      else if (takenElsewhere(folder, mine)) end("laptop", "answered");
    }, 400);
    // The request expired (sangam counts it a no): even when nobody says so.
    const expiry = setTimeout(
      () => end("laptop", "expired"),
      Math.max(0, expiresAt - Date.now()) + graceMs,
    );
    // The daemon restarted while it waited: ask it again once it's back (the
    // phone shows it anew), until it's answered somewhere or expires.
    let retry: ReturnType<typeof setTimeout> | undefined;
    const lost = () => {
      if (finished) return;
      if (!connected) return end(null, "no daemon");
      buf = "";
      retry = setTimeout(() => {
        if (finished) return;
        socket = connect(path);
        wire();
      }, RECONNECT_MS);
    };
    const wire = () => {
      socket.on("connect", () => {
        connected = true;
        socket.write(`${JSON.stringify(request)}\n`);
      });
      socket.setEncoding("utf8");
      socket.on("data", onData);
      socket.on("error", lost);
      socket.on("close", lost);
    };
    function onData(chunk: string) {
      buf += chunk;
      for (let nl = buf.indexOf("\n"); nl >= 0; nl = buf.indexOf("\n")) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        let msg: { t?: string; approve?: boolean; method?: string; text?: string };
        try {
          msg = JSON.parse(line);
        } catch {
          continue;
        }
        if (msg.t !== "answer") continue;
        // First answer wins: the laptop may have answered a moment before.
        const took = existsSync(folder) && !answered(folder) && claim(folder);
        // "took" only once sangam's answer is written; if it can't be (a full
        // disk), a no goes in its place, and the phone hears "failed".
        let reply: "took" | "late" | "failed" = took ? "took" : "late";
        if (took) {
          mine = true;
          try {
            rmSync(join(folder, "method"), { force: true });
            if (msg.approve && msg.method && /^(squash|merge|rebase)$/.test(msg.method))
              put(folder, "method", msg.method);
            // What's posted is what the phone showed: its edit, or the original
            // (never an edit made meanwhile in the laptop's popup).
            if (msg.approve) {
              const text = typeof msg.text === "string" ? msg.text : readRaw(join(folder, "orig"));
              if (text !== null) putRaw(folder, "text", text);
            }
            put(folder, "answer", msg.approve ? "yes" : "no");
          } catch {
            // The folder went meanwhile (sangam is done with it), or the disk
            // is full: whatever was written, sangam must not act on half of it.
            reply = "failed";
            try {
              rmSync(join(folder, "method"), { force: true });
              writeFileSync(join(folder, "answer"), "no\n");
            } catch {
              // gone
            }
          }
        }
        socket.write(`${JSON.stringify({ t: reply })}\n`);
        end(took ? "phone" : "laptop", "answered");
      }
    }
    wire();
  });
}
