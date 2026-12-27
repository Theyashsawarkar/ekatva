/**
 * Apps on their way from the laptop's shelf: the shared pieces. They show
 * only on the Apps page ("On their way", installs.tsx); elsewhere the Apps
 * tab carries a dot while one is on its way or ended unseen, and Android's
 * notification shows the progress outside the app (core/packages.ts).
 */
import { useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import type { InstallJob, PhonePackages } from "../core/packages";
import { AppLogo } from "./app-logo";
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

/** One line for a job: where it is. */
export function stageLine(j: InstallJob): string {
  const pct = j.size ? Math.round((j.got / j.size) * 100) : 0;
  const mb = (n: number) => (n / 1048576).toFixed(1);
  switch (j.stage) {
    case "queued":
      return "Waiting for the one before it";
    case "downloading":
      return `Downloading · ${mb(j.got)} of ${mb(j.size)} MB · ${pct}%${j.attempt > 1 ? ` · try ${j.attempt} of 3` : ""}${j.message ? ` · ${j.message}` : ""}`;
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
      <AppLogo name={j.label} pkg={j.package} fallback={j.icon} size={size - 12} />
    </View>
  );
}
