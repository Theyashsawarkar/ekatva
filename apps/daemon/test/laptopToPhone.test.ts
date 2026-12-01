import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Posted } from "../src/services/desktopNotifications.js";
import { NotificationBridge } from "../src/services/notifyBridge.js";

// The bridge keeps a history file: in a folder of the test's own, never the real one.
process.env.XDG_STATE_HOME = mkdtempSync(join(tmpdir(), "ekatva-l2p-"));

/** A desktop whose notifications the test posts, and a phone that records what it was shown. */
function setup() {
  let posted: ((n: Posted) => void) | null = null;
  const desktop = {
    onPosted: (cb: (n: Posted) => void) => {
      posted = cb;
      return () => undefined;
    },
    onClosed: () => () => undefined,
    onAction: () => () => undefined,
    start: () => undefined,
    stop: () => undefined,
  };
  const shown: string[] = [];
  const phone = {
    notifications: {
      show: {
        mutate: async (n: { title: string }) => {
          shown.push(n.title);
        },
      },
    },
  };
  const b = new NotificationBridge(
    desktop as never,
    () => [{ key: "p", name: "Test phone", seesLaptop: true, phone: phone as never }],
    (async () => null) as never,
  );
  b.start();
  const post = async (app: string, title: string, id: number) => {
    posted?.({ id, app, title, body: "", icon: "", urgency: 1, image: "", desktopEntry: "" });
    await new Promise((r) => setTimeout(r, 20));
  };
  return { b, shown, post };
}

describe("the laptop's notifications on the phone", () => {
  it("shows an app's notification on the phone", async () => {
    const { shown, post } = setup();
    await post("demo-app", "Build finished", 1);
    expect(shown).toEqual(["Build finished"]);
  });

  it("keeps sangam's approval prompts out, not its other notifications", async () => {
    const { shown, post } = setup();
    await post("sangam", "Claude Code wants to merge (squash) acme/shop#7", 3);
    await post("sangam", "Merged: Docs fix", 4);
    expect(shown).toEqual(["Merged: Docs fix"]);
  });

  it("keeps dvarapala's out (ekatva shows its own for the request), but in the history", async () => {
    const { b, shown, post } = setup();
    await post("dvarapala", "Approval requested", 2);
    expect(shown).toEqual([]);
    expect(b.history.list().items.map((h) => h.title)).toContain("Approval requested");
  });
});
