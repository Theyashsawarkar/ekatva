import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { Btn, Glyph, Page, Panel, Txt } from "./lac";
import { askPower, type PowerAction } from "./power";
import { useApp, useLaptop, useLink } from "./state";
import { k } from "./theme";

interface LinkStatus {
  name: string;
  session: boolean;
  loginScreen: boolean;
  battery: { percent: number; charging: boolean } | null;
  uptime: number;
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
          const now = Date.now();
          if (!s.session && !s.loginScreen && s.uptime > 120) {
            if (started === null) started = now;
            setRestartingFor(now - started);
          } else {
            started = null;
            setRestartingFor(0);
          }
        })
        .catch(() => undefined);
    void read();
    const t = setInterval(read, 5000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [session, link.status]);

  const power = (what: PowerAction) => askPower(session, confirm, name, what);

  const battery = status?.battery
    ? `${status.battery.percent}%${status.battery.charging ? ", charging" : ""}`
    : null;
  // No session and no login screen, with the laptop up a while: ekatva on it is
  // restarting (an update), not logged out. The phone goes back into it by itself
  // (the link reconnects phones once the session is back): say so, offer nothing.
  // A minute of it, though, and the power buttons come back (it may not return).
  const restarting =
    status !== null && !status.session && !status.loginScreen && status.uptime > 120;
  const longGone = restartingFor > 60_000;

  return (
    <Page title={name}>
      <Panel>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Glyph name={restarting ? "spin" : "lock"} color={k.amber} size={42} radius={13} />
          <View style={{ flex: 1 }}>
            <Txt display w="700" size={20}>
              {restarting ? `Reconnecting to ${name}` : "At the login screen"}
            </Txt>
            <Txt size={13} color={k.sub} style={{ marginTop: 2 }}>
              {restarting
                ? longGone
                  ? `ekatva on ${name} hasn't come back yet.`
                  : `ekatva on ${name} is restarting: back in a moment.`
                : status && !status.loginScreen
                  ? "Starting up: the login screen isn't ready yet."
                  : "It restarted and nobody is logged in yet."}
              {battery ? ` Battery ${battery}.` : ""}
            </Txt>
          </View>
        </View>
      </Panel>
      {restarting ? null : grants.includes("unlock") ? (
        <Btn
          label={`Log in to ${name}`}
          kind="solid"
          disabled={status !== null && !status.loginScreen}
          onPress={() => router.push("/laptop-unlock?mode=login")}
        />
      ) : (
        <Txt size={13} color={k.sub} style={{ marginTop: 14 }}>
          Logging in from this phone needs the "Unlock the laptop" permission (ekatva grant …
          unlock).
        </Txt>
      )}
      {grants.includes("power") && (!restarting || longGone) ? (
        <>
          <Btn label="Restart" onPress={() => power("reboot")} />
          <Btn label="Power off" kind="danger" onPress={() => power("poweroff")} />
        </>
      ) : null}
    </Page>
  );
}
