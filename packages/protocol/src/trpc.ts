/**
 * The one procedure builder every ekatva API uses. Each procedure names
 * its capability; the middleware refuses callers without it, and records
 * the call in the journal: every mutation, and queries marked `audit`
 * (reading a file is worth knowing about; polling the battery isn't).
 */
import { initTRPC, TRPCError } from "@trpc/server";

/** How long the same `auditOnce` read by the same actor is written only once. */
export const AUDIT_REPEAT_MS = 10 * 60_000;
/** At most this many reads remembered: the oldest go first (a peer can't grow it). */
const AUDIT_REMEMBER = 1000;
const lastAudit = new Map<string, number>();
/** True when this read was written less than AUDIT_REPEAT_MS ago (and notes it when not). */
export function repeated(key: string, now = Date.now()): boolean {
  const was = lastAudit.get(key);
  if (was !== undefined && now - was < AUDIT_REPEAT_MS) return true;
  lastAudit.delete(key); // re-inserted last: the map stays oldest first
  lastAudit.set(key, now);
  while (lastAudit.size > AUDIT_REMEMBER) {
    const oldest = lastAudit.keys().next().value;
    if (oldest === undefined) break;
    lastAudit.delete(oldest);
  }
  return false;
}

import type { AppGrant } from "./apps.js";
import type { Capability } from "./capabilities.js";
import type { Actor, Journal, Undo } from "./journal.js";

interface Issue {
  code?: string;
  path?: PropertyKey[];
  message: string;
  minimum?: number | bigint;
  maximum?: number | bigint;
}

/** zod's issues as one sentence for people: "percent must be at least 1". */
export function readableIssues(issues: Issue[]): string {
  const i = issues[0];
  if (!i) return "That isn't a valid request";
  const field = (i.path ?? []).filter((p) => typeof p === "string").join(".");
  const what = field || "The value";
  if (i.code === "too_small" && i.minimum !== undefined)
    return `${what} must be at least ${i.minimum}`;
  if (i.code === "too_big" && i.maximum !== undefined)
    return `${what} must be at most ${i.maximum}`;
  return field ? `${field}: ${i.message}` : i.message;
}

export interface Meta {
  cap: Capability;
  /** Record this query or subscription too (mutations always are). */
  audit?: boolean;
  /**
   * An audited read that a screen re-reads while it's open (History, an
   * agent's chat): the same read by the same actor is written once per
   * AUDIT_REPEAT_MS. Never for reads whose answer changes what was seen (the
   * clipboard, messages, calls, files): those are written every time.
   */
  auditOnce?: boolean;
  /** Mutations are recorded unless this is false: events reported, not actions taken. */
  record?: boolean;
  /** A readable line for queries; mutations say it through `act`. */
  summary?: (input: unknown) => string;
}

/** What a handler tells the journal about what it just did. */
export interface Act {
  summary?: string;
  undo?: Undo;
  undoes?: number;
  /** Leave this one out of the log (an app's method its manifest marks `log: false`). */
  quiet?: boolean;
}

export interface BaseContext {
  /** Who is asking. */
  actor: Actor;
  /** Read on every call, so a revoked grant stops the very next one. */
  grants: { has(c: Capability | AppGrant): boolean };
  journal: Journal;
}

export function createApi<Ctx extends BaseContext>() {
  const t = initTRPC
    .context<Ctx>()
    .meta<Meta>()
    .create({
      isServer: true,
      allowOutsideOfServer: true,
      // Never send stack traces to the other device.
      isDev: false,
      // A bad input says what's wrong in one sentence, not zod's JSON.
      errorFormatter: ({ shape, error }) => {
        const issues = (error.cause as { issues?: Issue[] } | undefined)?.issues;
        return issues?.length ? { ...shape, message: readableIssues(issues) } : shape;
      },
    });

  const guarded = t.procedure.use(async ({ ctx, meta, path, type, getRawInput, next }) => {
    if (!meta?.cap) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: `${path} names no capability`,
      });
    }
    const act: Act = {};
    const log = type === "mutation" ? meta.record !== false : meta.audit === true;
    if (!ctx.grants.has(meta.cap)) {
      if (log) {
        await ctx.journal.record({
          actor: ctx.actor,
          action: path,
          summary: `Refused: ${path} needs "${meta.cap}"`,
          input: await getRawInput().catch(() => undefined),
          ok: false,
          error: "not granted",
        });
      }
      throw new TRPCError({ code: "FORBIDDEN", message: `this device may not use "${meta.cap}"` });
    }
    const result = await next({ ctx: { act } });
    if (log && !act.quiet) {
      const input = await getRawInput().catch(() => undefined);
      // A read a screen repeats (meta.auditOnce): the first is written, the same read by
      // the same actor again within AUDIT_REPEAT_MS isn't (2026-12-01: History re-read
      // every 10 s filled the log). Failures are always written. The actor's name is in
      // the key: every agent on the laptop has the key "local".
      if (
        type === "query" &&
        meta.auditOnce === true &&
        result.ok &&
        repeated(JSON.stringify([ctx.actor.key, ctx.actor.name, path, input ?? null]))
      )
        return result;
      const error = result.ok ? undefined : result.error.message;
      await ctx.journal.record({
        actor: ctx.actor,
        action: path,
        summary: act.summary ?? meta.summary?.(input) ?? path,
        input,
        ok: result.ok,
        ...(error ? { error } : {}),
        ...(result.ok && act.undo ? { undo: act.undo } : {}),
        ...(act.undoes ? { undoes: act.undoes } : {}),
      });
    }
    return result;
  });

  return {
    router: t.router,
    mergeRouters: t.mergeRouters,
    procedure: guarded,
    createCallerFactory: t.createCallerFactory,
  };
}
