/**
 * A request from dvarapala (an agent's commands, root or as you) or pramana
 * opens its review sheet by itself, from the bottom, over whatever screen
 * you're on (2026-12-01): no strip on Home or Agents to find and tap.
 *
 * Once per request: closed, it waits (its notification stays) and opens
 * again the next time you come back to ekatva, if it still waits. One
 * already being answered on the laptop doesn't open; one answered goes.
 */
import { router, usePathname } from "expo-router";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { closeOverlays } from "./lac";
import { useApp, useLink, useWatch, watchOf } from "./state";

export function RootOpener() {
  const { session, phase } = useApp();
  const link = useLink();
  const client = link.status === "online" ? session?.link.client : null;
  const roots = useWatch(
    "root.pending",
    () => client?.root.pending.query().catch(() => []) ?? null,
    watchOf(client?.root.watch.subscribe),
    [client],
  );
  const path = usePathname();
  /** Requests already opened (closed ones wait for you to come back). */
  const opened = useRef(new Set<string>());

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") opened.current.clear();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (phase !== "ready") return;
    // The first request waiting that hasn't been opened (one you closed
    // doesn't hold back the next).
    const waiting = (roots.data ?? []).find(
      (r) =>
        r.state !== "running" &&
        !(r.state === "checking" && r.by === "laptop") &&
        !opened.current.has(r.id),
    );
    if (!waiting) return;
    // Already looking at it.
    if (path === `/root/${waiting.id}`) {
      opened.current.add(waiting.id);
      return;
    }
    // Another request's sheet is open (or still closing): this one opens
    // once it's gone (the path changes, and this runs again).
    if (path.startsWith("/root/")) return;
    opened.current.add(waiting.id);
    // Over everything: an open sheet or menu would hide it.
    closeOverlays();
    router.push({ pathname: "/root/[id]", params: { id: waiting.id } });
  }, [roots.data, phase, path]);

  return null;
}
