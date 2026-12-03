/**
 * Apps on their way from the laptop's shelf (2026-12-03 redesign): one slim
 * strip floating above the tab bar, on every screen but Apps. A ring fills
 * as the build downloads, around the app's own logo; one line says where it
 * is ("Downloading · 42%", "Waiting", "Installing…", then how it ended) and
 * how many more are coming. Tap it: the Apps page, where every install is
 * listed with its progress (and Try again for one that failed); the strip
 * goes, and doesn't come back for installs you've seen end there.
 * The notification shows the same progress outside the app (core/packages.ts).
 */
import { router, usePathname } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle } from "react-native-svg";
import type { InstallJob, PhonePackages } from "../core/packages";
import { AppLogo } from "./app-logo";
import { Icon } from "./icon";
import { DOCK_STEP, Txt, useDockSlot } from "./lac";
import { useApp } from "./state";
import { k } from "./theme";

/** The installs as the phone has them, kept current. */
export function useInstalls(): { jobs: InstallJob[]; packages: PhonePackages | null } {
  const { session } = useApp();
  const pk = (session?.services.packages as unknown as PhonePackages | undefined) ?? null;
  const [jobs, setJobs] = useState<InstallJob[]>([]);
  useEffect(() => {
    if (!pk?.watch) return;
    return pk.watch((j) => setJobs([...j.map((x) => ({ ...x }))]));
  }, [pk]);
  return { jobs, packages: pk };
}

const active = (j: InstallJob) =>
  j.stage === "queued" || j.stage === "downloading" || j.stage === "installing";

/** One line for a job: where it is. */
export function stageLine(j: InstallJob): string {
  const pct = j.size ? Math.round((j.got / j.size) * 100) : 0;
  const mb = (n: number) => (n / 1048576).toFixed(1);
  switch (j.stage) {
    case "queued":
      return "Waiting for the one before it";
    case "downloading":
      return `Downloading · ${mb(j.got)} of ${mb(j.size)} MB · ${pct}%${j.attempt > 1 ? ` · try ${j.attempt} of 3` : ""}`;
    case "installing":
      return "Installing… Android may ask you";
    case "done":
      return j.outcome === "updated"
        ? "Updated"
        : j.outcome === "reinstalled"
          ? "Reinstalled"
          : "Installed";
    default:
      return j.outcome === "cancelled"
        ? "Not installed: you said no"
        : j.message || "Couldn't install it";
  }
}

/** The ring around the logo: how much has arrived (a full faint ring while waiting or installing). */
export function Ring({ j, size = 44 }: { j: InstallJob; size?: number }) {
  const sw = 3;
  const rr = (size - sw) / 2;
  const len = 2 * Math.PI * rr;
  const frac =
    j.stage === "downloading" ? (j.size ? j.got / j.size : 0) : j.stage === "queued" ? 0 : 1;
  const color =
    j.stage === "done"
      ? k.sage
      : j.stage === "failed"
        ? k.rose
        : j.stage === "queued"
          ? k.amber
          : k.text;
  const spin = useRef(new Animated.Value(0)).current;
  const busy = j.stage === "installing" || j.stage === "queued";
  useEffect(() => {
    if (!busy) return;
    const loop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: 1400, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [busy, spin]);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={[StyleSheet.absoluteFill, busy ? { transform: [{ rotate }] } : null]}>
        <Svg width={size} height={size}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={rr}
            stroke={k.line2}
            strokeWidth={sw}
            fill="none"
          />
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={rr}
            stroke={color}
            strokeWidth={sw}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={busy ? `${len * 0.28} ${len}` : `${len * frac} ${len}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        </Svg>
      </Animated.View>
      <AppLogo name={j.label} pkg={null} size={size - 12} />
    </View>
  );
}

export function InstallProgress() {
  const { phase } = useApp();
  const { jobs } = useInstalls();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const onApps = path === "/apps";
  // What the strip shows: installs on their way, and endings you haven't seen on the Apps page.
  const shown = jobs.filter((j) => active(j) || !j.seen);
  const showing = phase === "ready" && shown.length > 0 && !onApps;
  const slot = useDockSlot(showing ? "install" : null);
  const rise = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(rise, {
      toValue: showing ? 1 : 0,
      useNativeDriver: true,
      damping: 18,
      stiffness: 220,
    }).start();
  }, [showing, rise]);
  if (!showing) return null;
  // The one to show: the one moving now, else the newest ending.
  const lead =
    shown.find((j) => j.stage === "downloading" || j.stage === "installing") ?? shown.at(-1)!;
  const more = shown.filter((j) => j !== lead && active(j)).length;
  const bad = lead.stage === "failed";
  const ok = lead.stage === "done";
  return (
    <Animated.View
      style={[
        s.wrap,
        {
          bottom: insets.bottom + 92 + slot * DOCK_STEP,
          opacity: rise,
          transform: [
            { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
          ],
        },
      ]}
    >
      <Pressable
        onPress={() => router.navigate("/apps")}
        accessibilityRole="button"
        accessibilityLiveRegion="polite"
        accessibilityLabel={`${lead.label} ${lead.versionName}: ${stageLine(lead)}. Open Apps`}
        style={({ pressed }) => [
          s.strip,
          { borderColor: ok ? `${k.sage}66` : bad ? `${k.rose}66` : k.line2 },
          pressed && { opacity: 0.85 },
        ]}
      >
        <Ring j={lead} size={40} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt w="600" size={14} lines={1}>
            {lead.label}{" "}
            <Txt size={12} color={k.sub}>
              {lead.versionName}
            </Txt>
          </Txt>
          <Txt size={12} lines={1} color={bad ? k.rose : ok ? k.sage : k.sub}>
            {bad ? `${stageLine(lead)} · tap to try again` : stageLine(lead)}
          </Txt>
        </View>
        {more ? (
          <View style={s.more}>
            <Txt size={11.5} w="600" color={k.text}>
              +{more}
            </Txt>
          </View>
        ) : null}
        <Icon name="chev" size={16} color={k.mute} />
      </Pressable>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { position: "absolute", left: 16, right: 16, zIndex: 44 },
  strip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    height: 60,
    paddingLeft: 10,
    paddingRight: 14,
    borderRadius: 30,
    borderWidth: 1,
    backgroundColor: k.plum,
    elevation: 10,
    shadowColor: "#000",
    shadowOpacity: 0.55,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  more: {
    paddingHorizontal: 8,
    height: 22,
    borderRadius: 11,
    backgroundColor: k.plum2,
    alignItems: "center",
    justifyContent: "center",
  },
});
