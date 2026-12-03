/**
 * Agents as tiles, like Home (2026-11-30, ~/Documents/mockups/ekatva-agents-grid.html
 * option A1): each session a square (its agent, its name, the one line it's
 * on, how long), a question as a wide amber tile you can answer from, and a
 * round + floating above the tab bar for a new session.
 */
import type { AgentSession } from "@ekatva/protocol";
import * as Haptics from "expo-haptics";
import { useEffect, useRef } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { h } from "../home/parts";
import { Icon } from "../icon";
import { Txt } from "../lac";
import { font, k } from "../theme";
import { ago, base, nameOf } from "./parts";

const GLYPH: Record<AgentSession["agent"], string> = {
  claude: "C",
  codex: "X",
  aider: "A",
  gemini: "G",
  other: "›",
};

/** A dot that breathes while the agent works. */
function Dot({ color, live }: { color: string; live: boolean }) {
  const o = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!live) {
      o.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(o, { toValue: 0.3, duration: 700, useNativeDriver: true }),
        Animated.timing(o, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [live, o]);
  return <Animated.View style={[t.dot, { backgroundColor: color, opacity: o }]} />;
}

/** One session as a square tile. */
export function SessionTile({
  a,
  fresh,
  onPress,
}: {
  a: AgentSession;
  /** Finished and not looked at yet. */
  fresh: boolean;
  onPress: () => void;
}) {
  const working = a.state === "working";
  const idle = a.state === "idle";
  const line = working
    ? `${a.activity || "Working"}${a.queued ? ` · ${a.queued} queued` : ""}`
    : a.state === "done"
      ? a.activity || "Finished"
      : `Idle in ${base(a.project)}`;
  const dot = working ? k.sage : a.state === "done" ? (fresh ? k.brass : k.text) : null;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${nameOf(a)}, ${working ? "working" : a.state === "done" ? (fresh ? "finished, new" : "finished") : "idle"}: ${line}`}
      style={({ pressed }) => [
        h.tile,
        t.square,
        {
          backgroundColor: pressed ? k.lift : k.ink2,
          borderColor: k.line,
          borderStyle: idle ? "dashed" : "solid",
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
      ]}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <View
          style={[
            t.ib,
            idle && { backgroundColor: "transparent", borderWidth: 1, borderColor: k.line },
          ]}
        >
          <Txt style={t.glyph} color={idle ? k.sub : k.text}>
            {GLYPH[a.agent]}
          </Txt>
        </View>
        {dot ? <Dot color={dot} live={working} /> : null}
      </View>
      <View>
        <Txt w="600" size={15} lines={1} color={idle ? k.sub : k.text}>
          {nameOf(a)}
        </Txt>
        <Txt size={12.5} color={k.sub} lines={2} style={{ marginTop: 2, lineHeight: 17 }}>
          {line}
        </Txt>
        <Txt style={t.mono} color={k.mute}>
          {base(a.project)} · {ago(a.since)}
        </Txt>
      </View>
    </Pressable>
  );
}

/** A session asking something on its screen: a wide amber tile, its first answers as buttons. */
export function QuestionTile({
  a,
  onOpen,
  onAnswer,
}: {
  a: AgentSession;
  onOpen: () => void;
  onAnswer: (key: string, label: string) => void;
}) {
  const q = a.question;
  if (!q) return null;
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`${nameOf(a)} asks you: ${q.text}. Open the session`}
      style={({ pressed }) => [
        h.tile,
        t.ask,
        { backgroundColor: pressed ? `${k.amber}22` : `${k.amber}12` },
      ]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View style={t.chip}>
          <Dot color={k.amber} live />
          <Txt size={11.5} w="600" color={k.amber}>
            Asks you
          </Txt>
        </View>
        <Txt style={t.mono} color={k.sub}>
          {nameOf(a)}
        </Txt>
      </View>
      <Txt w="600" size={16.5} style={{ marginTop: 12, lineHeight: 23 }}>
        {q.text}
      </Txt>
      <View style={{ gap: 8, marginTop: 12 }}>
        {q.options.slice(0, 3).map((o, i) => (
          <Pressable
            key={o.key}
            onPress={() => onAnswer(o.key, o.label)}
            accessibilityRole="button"
            accessibilityLabel={`Answer ${o.label}`}
            style={({ pressed }) => [
              t.ans,
              i === 0
                ? { backgroundColor: k.amber, borderColor: "transparent" }
                : { backgroundColor: pressed ? k.lift : "transparent" },
              { opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Txt w="600" size={14} color={i === 0 ? k.ink : k.text} lines={1} style={{ flex: 1 }}>
              {o.label}
            </Txt>
          </Pressable>
        ))}
      </View>
    </Pressable>
  );
}

/** The round + for a new session, floating above the tab bar; it tucks away while you scroll down. */
export function NewSessionButton({ onPress, hidden }: { onPress: () => void; hidden: boolean }) {
  const insets = useSafeAreaInsets();
  const away = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.spring(away, {
      toValue: hidden ? 1 : 0,
      useNativeDriver: true,
      damping: 18,
      stiffness: 200,
    }).start();
  }, [hidden, away]);
  const to = (v: number) =>
    Animated.spring(press, {
      toValue: v,
      useNativeDriver: true,
      damping: 14,
      stiffness: 320,
    }).start();
  return (
    <Animated.View
      pointerEvents={hidden ? "none" : "box-none"}
      style={[
        t.fabWrap,
        {
          bottom: insets.bottom + 92,
          opacity: away.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
          transform: [
            { translateY: away.interpolate({ inputRange: [0, 1], outputRange: [0, 24] }) },
            {
              scale: Animated.multiply(
                press,
                away.interpolate({ inputRange: [0, 1], outputRange: [1, 0.8] }),
              ),
            },
          ],
        },
      ]}
    >
      <Pressable
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
          onPress();
        }}
        onPressIn={() => to(0.92)}
        onPressOut={() => to(1)}
        accessibilityRole="button"
        accessibilityLabel="New session"
        style={t.fab}
      >
        <Icon name="plus" size={26} color={k.ink} />
      </Pressable>
    </Animated.View>
  );
}

const t = StyleSheet.create({
  square: { flex: 1, aspectRatio: 1, padding: 14, justifyContent: "space-between" },
  ask: { padding: 14, marginBottom: 10, borderColor: `${k.amber}8c` },
  ib: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: k.plum,
    alignItems: "center",
    justifyContent: "center",
  },
  glyph: { fontFamily: font.monoSemi, fontSize: 15 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 4 },
  mono: { fontFamily: font.mono, fontSize: 11, marginTop: 6 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: `${k.amber}80`,
    borderRadius: 99,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  // Full width, text from the left (2026-12-03: answers are never centred).
  ans: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: k.line2,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  fabWrap: { position: "absolute", right: 20 },
  fab: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: k.text,
    alignItems: "center",
    justifyContent: "center",
    elevation: 12,
    shadowColor: "#000",
    shadowOpacity: 0.7,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 10 },
    borderWidth: 6,
    borderColor: k.ink,
  },
});
