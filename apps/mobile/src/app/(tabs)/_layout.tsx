import { Tabs } from "expo-router";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { Animated, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle } from "react-native-svg";
import type { InstallJob } from "../../core/packages";
import { Icon, type IconName } from "../../ui/icon";
import { useIncomingShare } from "../../ui/incoming-share";
import { useInstalls } from "../../ui/install-progress";
import { useApp, useLink, useWatch, watchOf } from "../../ui/state";
import { k } from "../../ui/theme";

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

const ICON: Record<string, IconName> = {
  index: "home",
  agents: "agents",
  files: "files",
  apps: "apps",
  settings: "settings",
};

/** Five places: Home (the controls), Agents, Files, Apps, Settings. The action log lives in Settings → History. */
export default function TabsLayout() {
  const { phase, session } = useApp();
  const link = useLink();
  const client = link.status === "online" ? session?.link.client : null;
  useIncomingShare(phase === "ready");
  // The Agents tab carries a dot while an agent or root asks for you.
  // Pushed by the laptop (shared with Home and Agents), polled only as a safety net.
  const agents = useWatch(
    "agents.list",
    () => client?.agents.list.query() ?? null,
    watchOf(client?.agents.watch.subscribe),
    [client],
  );
  const roots = useWatch(
    "root.pending",
    () => client?.root.pending.query().catch(() => []) ?? null,
    watchOf(client?.root.watch.subscribe),
    [client],
  );
  const needs = (agents.data ?? []).filter((a) => a.question).length + (roots.data?.length ?? 0);
  // The Apps tab carries one while an app on this phone waits to link, or an
  // install is on its way (or ended and you haven't looked): Apps lists them.
  const { jobs } = useInstalls();
  const installs = installsMark(jobs);
  const [appsWait, setAppsWait] = useState(0);
  useEffect(() => {
    if (!session) return;
    const read = () => setAppsWait(session.apps.waiting().length);
    read();
    return session.apps.onChange(read);
  }, [session]);
  return (
    <Tabs
      // Tabs you aren't on stop rendering (their polls stop too: usePoll asks only in focus).
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: k.ink },
        freezeOnBlur: true,
      }}
      tabBar={(props) => (
        <TabBar {...props} badge={needs > 0} appsBadge={appsWait > 0} installs={installs} />
      )}
    >
      <Tabs.Screen name="index" options={{ title: "Home" }} />
      <Tabs.Screen name="agents" options={{ title: "Agents" }} />
      <Tabs.Screen name="files" options={{ title: "Files" }} />
      <Tabs.Screen name="apps" options={{ title: "Apps" }} />
      <Tabs.Screen name="settings" options={{ title: "Settings" }} />
    </Tabs>
  );
}

/** A floating pill, icons only; where you are is brass on plum. */
function TabBar({
  state,
  navigateToTab,
  descriptors,
  badge,
  appsBadge,
  installs,
}: BottomTabBarProps & { badge: boolean; appsBadge: boolean; installs: InstallsMark }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: insets.bottom + 14,
        alignItems: "center",
      }}
    >
      <View
        style={{
          flexDirection: "row",
          gap: 6,
          padding: 6,
          borderRadius: 999,
          backgroundColor: k.tile,
          borderWidth: 1,
          borderColor: k.line2,
          elevation: 14,
          shadowColor: "#000",
          shadowOpacity: 0.6,
          shadowRadius: 20,
          shadowOffset: { width: 0, height: 18 },
        }}
      >
        {state.routes.map((route, i) => {
          const name = ICON[route.name];
          if (!name) return null;
          const on = state.index === i;
          const title = descriptors[route.key]?.options.title ?? route.name;
          const apps = route.name === "apps";
          // Apps: a ring while an install runs, else a dot for how one ended (green / red) or an app waiting to link (amber).
          const ring = apps && installs?.kind === "ring" ? installs : null;
          const dotColor =
            route.name === "agents" && badge
              ? k.amber
              : apps && installs?.kind === "dot"
                ? installs.color
                : apps && appsBadge
                  ? k.amber
                  : null;
          const dot = dotColor !== null;
          const said = apps
            ? (installs?.said ?? (appsBadge ? "an app waits to link" : ""))
            : "something asks you";
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={dot || ring ? `${title}, ${said}` : title}
              onPress={() => {
                if (!on) navigateToTab(route.key);
              }}
              style={{
                width: 54,
                height: 48,
                borderRadius: 999,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: on ? k.plum2 : "transparent",
              }}
            >
              {ring ? <TabRing frac={ring.frac} /> : null}
              <Icon name={name} size={23} color={on ? k.brass2 : k.mute} />
              {dot ? (
                <View
                  style={{
                    position: "absolute",
                    top: 6,
                    right: 10,
                    width: 12,
                    height: 12,
                    borderRadius: 99,
                    backgroundColor: dotColor,
                    borderWidth: 2,
                    // The bar behind it (its chosen pill when on), so the dot reads as cut out.
                    borderColor: on ? k.plum2 : k.tile,
                  }}
                />
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

type InstallsMark =
  | { kind: "ring"; frac: number | null; said: string }
  | { kind: "dot"; color: string; said: string }
  | null;

/** What the Apps tab shows for installs: running (a ring, filling while it downloads), or how the last unseen one ended. */
function installsMark(jobs: InstallJob[]): InstallsMark {
  const moving = jobs.find((j) => j.stage === "downloading" || j.stage === "installing");
  const waiting = jobs.some((j) => j.stage === "queued");
  if (moving || waiting) {
    const j = moving;
    const frac = j?.stage === "downloading" && j.size ? j.got / j.size : null;
    const said = j
      ? `${j.label} ${frac === null ? "installing" : `downloading, ${Math.round(frac * 100)}%`}`
      : "an install is waiting";
    return { kind: "ring", frac, said };
  }
  const ended = jobs.filter((j) => !j.seen && (j.stage === "done" || j.stage === "failed"));
  if (!ended.length) return null;
  if (ended.some((j) => j.stage === "failed"))
    return { kind: "dot", color: k.rose, said: "an install didn't finish" };
  return { kind: "dot", color: k.sage, said: "installed" };
}

/** A thin ring around the Apps icon: fills with the download, spins while it waits or installs. */
function TabRing({ frac }: { frac: number | null }) {
  const size = 40;
  const sw = 2.5;
  const r = (size - sw) / 2;
  const len = 2 * Math.PI * r;
  const spin = useRef(new Animated.Value(0)).current;
  const busy = frac === null;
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
    <Animated.View
      pointerEvents="none"
      style={{
        position: "absolute",
        width: size,
        height: size,
        transform: busy ? [{ rotate }] : [],
      }}
    >
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={k.line2} strokeWidth={sw} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={k.text}
          strokeWidth={sw}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={busy ? `${len * 0.28} ${len}` : `${len * Math.max(0.04, frac)} ${len}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
    </Animated.View>
  );
}
