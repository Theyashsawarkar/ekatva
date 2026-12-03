/**
 * Logging in to the laptop from the phone, and following it to the desktop
 * (2026-12-03, design C in ~/Documents/mockups/ekatva-login-screen.html:
 * "see the laptop's screen"). The top half mirrors, as text, what the
 * laptop's console shows: the login box, "Logging in…", or a bare cursor.
 * It's drawn from what the laptop reports, not captured: there's no desktop
 * yet to capture. Logging in is a slide (a pocket can't do it), then the
 * fingerprint for the saved password.
 *
 * After the password, it isn't done until the desktop answers: once on
 * 3 Dec the session opened and sway never came up, the laptop showed a
 * blinking cursor and the phone said nothing. So DesktopWait follows
 * password → session → desktop, and when the desktop is late offers
 * Start the desktop (a phone login's session can start sway again), Log out
 * and Restart, with sway's last lines.
 */
import type { Status } from "@ekatva/protocol";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { errorText } from "./errors";
import { Slide } from "./home/power-row";
import { Icon } from "./icon";
import { Btn, Page, Panel, Pill, Txt, toast } from "./lac";
import { askPower, type PowerAction } from "./power";
import { useApp, useLaptop, useLink } from "./state";
import { k } from "./theme";

interface LinkStatus {
  name: string;
  session: boolean;
  loginScreen: boolean;
  /** Whose login it is (an older link leaves it out). */
  user?: string | null;
  battery: { percent: number; charging: boolean } | null;
  uptime: number;
}

/** After this long with no desktop, it didn't start: say so, offer the ways out. */
const LATE_MS = 45_000;

/** When this phone last logged in (ms): between the password and the session, it's "logging in". */
let loggingInAt = 0;
export function markLoggingIn(): void {
  loggingInAt = Date.now();
}

/** Re-renders every `ms` while `on`: for the clock and the seconds counted. */
function useTick(ms: number, on = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms, on]);
  return now;
}

const clock = (t: number) =>
  new Date(t).toLocaleString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    weekday: "short",
    day: "2-digit",
    month: "short",
  });

/** The laptop's console, as text: what someone at the laptop sees now. */
function Mirror({ children, bad }: { children: React.ReactNode; bad?: boolean }) {
  return (
    <View
      accessible
      accessibilityLabel="What the laptop's screen shows"
      style={{
        backgroundColor: k.term,
        borderWidth: 1,
        borderColor: bad ? `${k.rose}73` : k.line2,
        borderRadius: 22,
        height: 230,
        padding: 14,
        overflow: "hidden",
      }}
    >
      <View style={{ position: "absolute", right: 12, top: 10 }}>
        <Pill label="tty1" />
      </View>
      {children}
    </View>
  );
}

const Mono = ({ children, color = k.sub }: { children: React.ReactNode; color?: string }) => (
  <Txt mono size={12} color={color}>
    {children}
  </Txt>
);

const Center = ({ children }: { children: React.ReactNode }) => (
  <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10 }}>
    {children}
  </View>
);

/** One step of password → session → desktop. */
function Step({
  state,
  label,
  aside,
}: {
  state: "ok" | "run" | "bad";
  label: string;
  aside?: string;
}) {
  const tint = state === "ok" ? k.sage : state === "run" ? k.amber : k.rose;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 11,
          backgroundColor: `${tint}2e`,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {state === "ok" ? (
          <Icon name="check" size={13} color={tint} />
        ) : state === "run" ? (
          <ActivityIndicator size={11} color={tint} />
        ) : (
          <Icon name="warn" size={13} color={tint} />
        )}
      </View>
      <Txt size={14} style={{ flex: 1 }}>
        {label}
      </Txt>
      {aside ? (
        <Txt size={12} color={k.mute}>
          {aside}
        </Txt>
      ) : null}
    </View>
  );
}

/**
 * Home while the laptop has nobody logged in (after a restart): ekatva-link
 * answers on its own, so the phone can log in, or restart or power off the
 * laptop. Each needs its grant (unlock, power), as on the laptop.
 */
export function AtLoginScreen() {
  const { session, confirm } = useApp();
  const laptop = useLaptop();
  const link = useLink();
  const name = laptop?.name ?? "the laptop";
  const grants = link.status === "online" ? link.grants : [];
  const [status, setStatus] = useState<LinkStatus | null>(null);
  /** How long it has looked like a restart (ms), counted by the status reads, not while drawing. */
  const [restartingFor, setRestartingFor] = useState(0);
  const now = useTick(1000);

  useEffect(() => {
    if (!session || link.status !== "online") return;
    let alive = true;
    let started: number | null = null;
    const read = () =>
      session.link
        .askLink<LinkStatus>("status")
        .then((s) => {
          if (!alive) return;
          setStatus(s);
          const t = Date.now();
          if (!s.session && !s.loginScreen && s.uptime > 120 && t - loggingInAt > 60_000) {
            if (started === null) started = t;
            setRestartingFor(t - started);
          } else {
            started = null;
            setRestartingFor(0);
          }
        })
        .catch(() => undefined);
    void read();
    const t = setInterval(read, 3000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [session, link.status]);

  const power = (what: PowerAction) => askPower(session, confirm, name, what);

  const battery = status?.battery
    ? `${status.battery.percent}%${status.battery.charging ? ", charging" : ""}`
    : null;
  const user = status?.user ?? "you";
  const loggingIn = now - loggingInAt < 60_000;
  // No session and no login screen, with the laptop up a while (and not just
  // logged in from here): ekatva on it is restarting (an update). The phone goes
  // back into it by itself; after a minute the power buttons come back.
  const restarting =
    !loggingIn && status !== null && !status.session && !status.loginScreen && status.uptime > 120;
  const longGone = restartingFor > 60_000;
  const booting = !loggingIn && !restarting && status !== null && !status.loginScreen;

  return (
    <Page
      title={name}
      right={
        battery ? (
          <Txt size={13} color={k.sub}>
            {battery}
          </Txt>
        ) : undefined
      }
    >
      <Mirror>
        {loggingIn ? (
          <Center>
            <Mono color={k.text}>Logging in from this phone…</Mono>
            <ActivityIndicator size="small" color={k.amber} />
          </Center>
        ) : restarting ? (
          <Center>
            <Mono color={k.text}>
              {longGone ? "ekatva hasn't come back" : "ekatva is restarting"}
            </Mono>
            <Mono>{longGone ? "Restart or power off below" : "back in a moment"}</Mono>
          </Center>
        ) : booting ? (
          <Center>
            <Mono color={k.text}>Starting up…</Mono>
            <Mono>the login screen isn't ready yet</Mono>
          </Center>
        ) : (
          <Center>
            <Mono>{clock(now)}</Mono>
            <View
              style={{
                borderWidth: 1,
                borderColor: k.line2,
                borderRadius: 12,
                paddingVertical: 10,
                paddingHorizontal: 16,
                width: 200,
                gap: 2,
              }}
            >
              <Mono
                color={k.text}
              >{`${name}${status?.battery ? ` · ${status.battery.percent}%` : ""}`}</Mono>
              <Mono color={k.mute}>{`Username: ${user}`}</Mono>
              <Mono color={k.mute}>Password: _</Mono>
            </View>
          </Center>
        )}
      </Mirror>

      <View style={{ height: 24 }} />

      {loggingIn || (restarting && !longGone) ? null : grants.includes("unlock") ? (
        <Slide
          tone="calm"
          icon="finger"
          label={`Slide to log in as ${user}`}
          disabled={status !== null && !status.loginScreen}
          onDone={() => router.push("/laptop-unlock?mode=login")}
          style={{ flex: 0, marginTop: 14 }}
        />
      ) : (
        <Txt size={13} color={k.sub} style={{ marginTop: 14 }}>
          Logging in from this phone needs the "Unlock the laptop" permission (ekatva grant …
          unlock).
        </Txt>
      )}
      {grants.includes("power") && (!restarting || longGone) ? (
        <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
          <Btn label="Restart" icon="refresh" onPress={() => power("reboot")} style={{ flex: 1 }} />
          <Btn
            label="Power off"
            kind="deny"
            icon="power"
            onPress={() => power("poweroff")}
            style={{ flex: 1 }}
          />
        </View>
      ) : null}
    </Page>
  );
}

/**
 * Logged in, the desktop not up yet: the session is there (ekatva answers),
 * the screen isn't. Shown in place of Home until a compositor answers.
 */
export function DesktopWait({
  desktop,
  reload,
}: {
  desktop: NonNullable<Status["desktop"]>;
  reload: () => void;
}) {
  const { session, confirm } = useApp();
  const link = useLink();
  const laptop = useLaptop();
  const name = laptop?.name ?? "the laptop";
  const client = link.status === "online" ? session?.link.client : null;
  const grants = link.status === "online" ? link.grants : [];
  const now = useTick(1000);
  const [busy, setBusy] = useState<"start" | "logout" | null>(null);
  /** Asked to start it again at: counts afresh from there. */
  const [againAt, setAgainAt] = useState(0);
  const from = Math.max(desktop.since ?? now, againAt);
  const secs = Math.max(0, Math.round((now - from) / 1000));
  const late = now - from > LATE_MS;

  const act = async (what: "start" | "logout") => {
    if (!client) return;
    if (what === "logout" && !(await confirm(`Log out of ${name}? Unsaved work there is lost.`)))
      return;
    setBusy(what);
    try {
      if (what === "start") await client.power.desktopStart.mutate();
      else await client.power.logout.mutate();
      toast(what === "start" ? "Starting the desktop again" : `Logging out of ${name}`);
      if (what === "start") setAgainAt(Date.now());
      reload();
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Page title={name}>
      <Mirror bad={late}>
        {late ? (
          <>
            <Txt mono size={15} color={k.text}>
              _
            </Txt>
            <View style={{ position: "absolute", left: 14, right: 14, bottom: 12, gap: 2 }}>
              <Mono color={k.rose}>{`no desktop after ${secs} s`}</Mono>
              {desktop.log.slice(-4).map((l, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: log lines, in order, may repeat
                <Txt key={i} mono size={10.5} color={k.mute} lines={1}>
                  {l}
                </Txt>
              ))}
            </View>
          </>
        ) : (
          <Center>
            <Mono color={k.text}>
              {againAt ? "Starting the desktop again…" : "Logged in. Starting the desktop…"}
            </Mono>
            <ActivityIndicator size="small" color={k.amber} />
          </Center>
        )}
      </Mirror>

      <Panel style={{ marginTop: 12, gap: 10 }}>
        <Step state="ok" label="Password checked" />
        <Step state="ok" label="Session opened" />
        <Step
          state={late ? "bad" : "run"}
          label={late ? "The desktop didn't start" : "Starting the desktop"}
          aside={`${secs} s`}
        />
      </Panel>

      {late ? (
        <>
          <Txt size={13} color={k.sub} style={{ marginTop: 12 }}>
            {`You're logged in, but ${name}'s screen shows an empty console.`}
          </Txt>
          {desktop.canRestart && grants.includes("unlock") ? (
            <Btn
              label="Start the desktop"
              kind="solid"
              busy={busy === "start"}
              onPress={() => void act("start")}
            />
          ) : null}
          <View style={{ flexDirection: "row", gap: 10 }}>
            {grants.includes("power") ? (
              <Btn
                label="Log out"
                busy={busy === "logout"}
                onPress={() => void act("logout")}
                style={{ flex: 1 }}
              />
            ) : null}
            {grants.includes("power") ? (
              <Btn
                label="Restart"
                onPress={() => askPower(session, confirm, name, "reboot")}
                style={{ flex: 1 }}
              />
            ) : null}
          </View>
        </>
      ) : (
        <Txt size={13} color={k.mute} style={{ marginTop: 12, textAlign: "center" }}>
          Usually ready in about 15 seconds.
        </Txt>
      )}
    </Page>
  );
}
