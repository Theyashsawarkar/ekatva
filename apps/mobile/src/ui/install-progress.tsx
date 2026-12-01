/**
 * An app on its way from the laptop's shelf (2026-12-01): a card at the
 * bottom of whatever screen you're on, in two steps you can follow:
 * "Downloading · 12.4 of 25.0 MB" with its bar, then "Installing…" (Android
 * may ask you), then how it ended; it goes by itself a few seconds later.
 * It doesn't block the screen.
 */
import { useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { InstallJob, PhonePackages } from "../core/packages";
import { Icon } from "./icon";
import { DOCK_STEP, Txt, useDockSlot } from "./lac";
import { useApp } from "./state";
import { k } from "./theme";

const mb = (n: number) => (n / 1048576).toFixed(1);

export function InstallProgress() {
  const { session, phase } = useApp();
  const [jobs, setJobs] = useState<InstallJob[]>([]);
  useEffect(() => {
    const pk = session?.services.packages as unknown as PhonePackages | undefined;
    if (!pk?.watch) return;
    return pk.watch(setJobs);
  }, [session]);
  const insets = useSafeAreaInsets();
  const showing = phase === "ready" && jobs.length > 0;
  // Its place in the bottom dock (above a pill put away before it).
  const slot = useDockSlot(showing ? "install" : null);
  if (!showing) return null;
  return (
    <View pointerEvents="none" style={[s.wrap, { bottom: insets.bottom + 92 + slot * DOCK_STEP }]}>
      {jobs.map((j) => (
        <Card key={j.id} j={j} />
      ))}
    </View>
  );
}

function Card({ j }: { j: InstallJob }) {
  const rise = useRef(new Animated.Value(0)).current;
  const bar = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(rise, {
      toValue: 1,
      useNativeDriver: true,
      damping: 18,
      stiffness: 220,
    }).start();
  }, [rise]);
  const frac = j.stage === "downloading" ? (j.size ? j.got / j.size : 0) : 1;
  useEffect(() => {
    Animated.timing(bar, { toValue: frac, duration: 220, useNativeDriver: false }).start();
  }, [frac, bar]);
  const ok = j.stage === "done";
  const bad = j.stage === "failed";
  const color = ok ? k.sage : bad ? k.rose : k.text;
  const line =
    j.stage === "downloading"
      ? `Downloading · ${mb(j.got)} of ${mb(j.size)} MB`
      : j.stage === "installing"
        ? "Installing… (Android may ask you)"
        : ok
          ? j.outcome === "updated"
            ? "Updated"
            : j.outcome === "reinstalled"
              ? "Reinstalled"
              : "Installed"
          : j.outcome === "cancelled"
            ? "Not installed: you said no"
            : j.message || "Couldn't install it";
  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      accessibilityLabel={`${j.label} ${j.versionName}: ${line}`}
      style={[
        s.card,
        {
          borderColor: ok ? `${k.sage}80` : bad ? `${k.rose}80` : k.line2,
          opacity: rise,
          transform: [
            { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [30, 0] }) },
          ],
        },
      ]}
    >
      <View style={s.row}>
        <View style={s.icon}>
          <Icon name={ok ? "check" : bad ? "warn" : "download"} size={18} color={color} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt w="600" size={14.5} lines={1}>
            {j.label}{" "}
            <Txt size={12.5} color={k.sub}>
              {j.versionName}
            </Txt>
          </Txt>
          <Txt size={12.5} color={bad ? k.rose : ok ? k.sage : k.sub} lines={2}>
            {line}
          </Txt>
        </View>
        {j.stage === "downloading" ? (
          <Txt size={12.5} w="600" color={k.sub}>
            {Math.round(frac * 100)}%
          </Txt>
        ) : null}
      </View>
      {j.stage === "downloading" || j.stage === "installing" ? (
        <View style={s.track}>
          <Animated.View
            style={[
              s.fill,
              {
                width: bar.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }),
                opacity: j.stage === "installing" ? 0.5 : 1,
              },
            ]}
          />
        </View>
      ) : null}
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { position: "absolute", left: 14, right: 14, gap: 8, zIndex: 44 },
  card: {
    backgroundColor: k.ink2,
    borderWidth: 1,
    borderRadius: 22,
    padding: 12,
    gap: 10,
    elevation: 10,
    shadowColor: "#000",
    shadowOpacity: 0.6,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
  },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: k.plum,
    alignItems: "center",
    justifyContent: "center",
  },
  track: { height: 5, borderRadius: 3, backgroundColor: k.lift, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 3, backgroundColor: k.text },
});
