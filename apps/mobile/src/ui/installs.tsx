/**
 * The Apps page's "On their way" (design A, 2026-12-03,
 * ~/Documents/mockups/ekatva-on-their-way.html): the install running now is
 * a card with its three stages, Download → Check → Install, each a segment
 * that fills, with speed and time left; the ones waiting fold into small
 * numbered rows; one that ended shows how (green, with Open; red, with what
 * went wrong and Dismiss). Download and install are separate steps
 * (2026-12-14): an install that failed keeps its download, and its button
 * installs that again ("Install again", "Update again"); only a failed
 * download is downloaded again. Being on the Apps page counts as seeing how
 * they ended, so the tab's dot goes.
 */
import { usePathname } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import type { InstallJob } from "../core/packages";
import { AppLogo } from "./app-logo";
import { errorText } from "./errors";
import { useInstalls } from "./install-progress";
import { H2, List, Pill, Txt, toast } from "./lac";
import { k } from "./theme";

const MB = (n: number) => (n / 1048576).toFixed(1);

/** Bytes a second for each download, from how fast they've been arriving (smoothed). */
function useSpeeds(jobs: InstallJob[]): Map<string, number> {
  const last = useRef(new Map<string, { t: number; got: number; bps: number }>());
  const [, tick] = useState(0);
  useEffect(() => {
    const now = Date.now();
    let changed = false;
    for (const j of jobs) {
      if (j.stage !== "downloading") continue;
      const was = last.current.get(j.id);
      if (!was || j.got < was.got) {
        last.current.set(j.id, { t: now, got: j.got, bps: 0 });
        continue;
      }
      const dt = (now - was.t) / 1000;
      if (dt < 0.8 || j.got === was.got) continue;
      const bps = (j.got - was.got) / dt;
      last.current.set(j.id, {
        t: now,
        got: j.got,
        bps: was.bps ? was.bps * 0.6 + bps * 0.4 : bps,
      });
      changed = true;
    }
    if (changed) tick((n) => n + 1);
  }, [jobs]);
  return new Map([...last.current].map(([id, v]) => [id, v.bps]));
}

function left(bytes: number, bps: number): string {
  if (!bps) return "";
  const s = Math.ceil(bytes / bps);
  return s < 60 ? `about ${s} s left` : `about ${Math.ceil(s / 60)} min left`;
}

type Step = { frac: number; state: "on" | "ok" | "bad" | "idle" };

/** How far each of the three stages is, for a job. */
function stepsOf(j: InstallJob): [Step, Step, Step] {
  const whole = j.size > 0 && j.got >= j.size;
  const got = j.size ? Math.min(1, j.got / j.size) : 0;
  const idle: Step = { frac: 0, state: "idle" };
  const ok: Step = { frac: 1, state: "ok" };
  switch (j.stage) {
    case "downloading":
      // The whole file in: it's being checked (size, readable, hash).
      return whole
        ? [ok, { frac: 0.5, state: "on" }, idle]
        : [{ frac: got, state: "on" }, idle, idle];
    case "installing":
      return [ok, ok, { frac: 0.5, state: "on" }];
    case "done":
      return [ok, ok, ok];
    case "failed": {
      if (j.failedAt === "install") return [ok, ok, { frac: 1, state: "bad" }];
      if (!whole) return [{ frac: got, state: "bad" }, idle, idle];
      return [ok, { frac: 1, state: "bad" }, idle];
    }
    default:
      return [idle, idle, idle];
  }
}

function Steps({ j }: { j: InstallJob }) {
  const steps = stepsOf(j);
  const ended = j.stage === "done";
  const third = j.update ? "Update" : "Install";
  const labels = ended
    ? ["Downloaded", "Checked", j.update ? "Updated" : "Installed"]
    : ["Download", "Check", third];
  return (
    <View style={{ flexDirection: "row", gap: 6 }}>
      {steps.map((s, i) => {
        const color = s.state === "ok" ? k.sage : s.state === "bad" ? k.rose : k.text;
        return (
          <View key={labels[i]} style={{ flex: 1, gap: 6 }}>
            <View
              style={{ height: 6, borderRadius: 3, backgroundColor: k.lift, overflow: "hidden" }}
            >
              <View
                style={{
                  width: `${Math.round(s.frac * 100)}%`,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: color,
                }}
              />
            </View>
            <Txt
              size={11.5}
              w={s.state === "on" ? "600" : "400"}
              color={s.state === "idle" ? k.mute : s.state === "on" ? k.text : color}
            >
              {labels[i]}
            </Txt>
          </View>
        );
      })}
    </View>
  );
}

/** One line under the name: where it is, in words. */
function line(j: InstallJob, bps: number): { text: string; color: string } {
  const whole = j.size > 0 && j.got >= j.size;
  switch (j.stage) {
    case "downloading":
      if (whole) return { text: "Checking it arrived whole", color: k.sub };
      if (j.message)
        return { text: `${MB(j.got)} of ${MB(j.size)} MB · ${j.message}`, color: k.amber };
      return {
        text: [
          `${MB(j.got)} of ${MB(j.size)} MB`,
          bps ? `${MB(bps)} MB/s` : "",
          left(j.size - j.got, bps),
          j.attempt > 1 ? `try ${j.attempt} of 3` : "",
        ]
          .filter(Boolean)
          .join(" · "),
        color: k.sub,
      };
    case "installing":
      return {
        text: `${j.update ? "Updating" : "Installing"} · Android may ask you`,
        color: k.sub,
      };
    case "done":
      return {
        text:
          j.outcome === "updated"
            ? "Updated"
            : j.outcome === "reinstalled"
              ? "Reinstalled"
              : "Installed",
        color: k.sage,
      };
    case "failed":
      if (j.failedAt === "install")
        return {
          text: `${
            j.outcome === "cancelled"
              ? `Not ${j.update ? "updated" : "installed"}: turned down on the phone`
              : j.message || `Couldn't ${j.update ? "update" : "install"} it`
          } · downloaded, ready to ${j.update ? "update" : "install"}`,
          color: k.rose,
        };
      return { text: j.message || "The download didn't finish", color: k.rose };
    default:
      return { text: "", color: k.sub };
  }
}

export function Installs() {
  const { jobs, packages } = useInstalls();
  const speeds = useSpeeds(jobs);
  const here = usePathname() === "/apps";
  // an install that ends while you're here counts as seen
  const unseen = jobs.filter((j) => (j.stage === "done" || j.stage === "failed") && !j.seen).length;
  useEffect(() => {
    if (here && unseen) packages?.acknowledge();
  }, [here, unseen, packages]);
  if (!jobs.length || !packages) return null;
  const cards = jobs.filter((j) => j.stage !== "queued");
  const waiting = jobs.filter((j) => j.stage === "queued");
  return (
    <View style={{ marginTop: 14, gap: 12 }}>
      <H2>On their way</H2>
      {cards.map((j) => {
        const pct = j.size ? Math.round((Math.min(j.got, j.size) / j.size) * 100) : 0;
        const l = line(j, speeds.get(j.id) ?? 0);
        const bad = j.stage === "failed";
        const ok = j.stage === "done";
        return (
          <List key={j.id}>
            <View style={{ padding: 16, gap: 12 }} accessibilityLiveRegion="polite">
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <AppLogo name={j.label} pkg={j.package} fallback={j.icon} size={44} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt w="600" size={15} lines={1}>
                    {j.label}{" "}
                    <Txt size={12.5} color={k.sub}>
                      {j.versionName}
                    </Txt>
                  </Txt>
                  <Txt size={12.5} lines={2} color={l.color}>
                    {l.text}
                  </Txt>
                </View>
                {j.stage === "downloading" && pct < 100 ? (
                  <Txt display w="700" size={20}>
                    {pct}%
                  </Txt>
                ) : ok ? (
                  <Pill
                    label="Open"
                    onPress={() =>
                      void packages.open(j.package).catch((e: unknown) => toast(errorText(e)))
                    }
                  />
                ) : null}
              </View>
              <Steps j={j} />
              {bad ? (
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Pill
                    label={
                      j.failedAt === "install"
                        ? j.update
                          ? "Update again"
                          : "Install again"
                        : "Download again"
                    }
                    tone="amber"
                    onPress={() =>
                      void packages.retry(j.id).catch((e: unknown) => toast(errorText(e)))
                    }
                  />
                  <Pill label="Dismiss" tone="ghost" onPress={() => packages.dismiss(j.id)} />
                </View>
              ) : null}
            </View>
          </List>
        );
      })}
      {waiting.length ? (
        <List>
          {waiting.map((j, i) => (
            <View
              key={j.id}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                paddingVertical: 12,
                paddingHorizontal: 16,
              }}
            >
              <View
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  backgroundColor: k.plum2,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Txt size={11.5} w="600" color={k.sub}>
                  {cards.filter((c) => c.stage !== "done" && c.stage !== "failed").length + i + 1}
                </Txt>
              </View>
              <AppLogo name={j.label} pkg={j.package} fallback={j.icon} size={30} />
              <Txt size={14} w="600" lines={1} style={{ flex: 1 }}>
                {j.label}{" "}
                <Txt size={12.5} color={k.sub}>
                  {j.versionName} · {MB(j.size)} MB
                </Txt>
              </Txt>
              <Txt size={12.5} color={k.amber}>
                {i === 0 ? "Next" : "Waiting"}
              </Txt>
            </View>
          ))}
        </List>
      ) : null}
    </View>
  );
}
