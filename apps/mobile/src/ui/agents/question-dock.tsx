/**
 * A question on the agent's screen (a permission, "trust this folder?"),
 * docked at the bottom where the message box was (2026-11-30): typing isn't
 * what it needs, a tap is. It rises in; the answer you'd most likely want is
 * the filled button. Claude's folder-trust question is said plainly, Yes first.
 */
import type { Question } from "@ekatva/protocol";
import * as Haptics from "expo-haptics";
import { useEffect, useRef } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";
import { Txt } from "../lac";
import { k } from "../theme";

/** Claude's "do you trust the files in this folder?": its Yes and its No. */
export function trustOf(q: Question): { yes: string; no: string } | null {
  const yes = q.options.find((o) => /\btrust\b/i.test(o.label) && /^yes\b/i.test(o.label));
  const no = q.options.find((o) => /^no\b/i.test(o.label));
  return yes && no ? { yes: yes.key, no: no.key } : null;
}

export function QuestionDock({
  q,
  who,
  project,
  bottom,
  onAnswer,
}: {
  q: Question;
  who: string;
  project: string;
  bottom: number;
  onAnswer: (key: string, label: string) => void;
}) {
  const rise = useRef(new Animated.Value(0)).current;
  // biome-ignore lint/correctness/useExhaustiveDependencies: rises again for each new question
  useEffect(() => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
    rise.setValue(0);
    Animated.spring(rise, {
      toValue: 1,
      useNativeDriver: true,
      damping: 20,
      stiffness: 220,
    }).start();
  }, [q.hash]);
  const trust = trustOf(q);
  // Trust: Yes first and filled. Anything else: as the agent lists them, the first filled.
  const options = trust
    ? [
        { key: trust.yes, label: "Yes, I trust this folder" },
        { key: trust.no, label: "No, exit" },
      ]
    : q.options;
  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      style={[
        s.dock,
        {
          paddingBottom: 14 + bottom,
          opacity: rise,
          transform: [
            { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [60, 0] }) },
          ],
        },
      ]}
    >
      <View style={s.head}>
        <View style={s.dot} />
        <Txt size={12.5} w="600" color={k.amber}>
          {who} asks you
        </Txt>
      </View>
      <Txt w="600" size={17} style={{ lineHeight: 24, marginTop: 8 }}>
        {trust ? "Trust this folder?" : q.text}
      </Txt>
      {trust ? (
        <Txt size={13.5} color={k.sub} style={{ lineHeight: 19, marginTop: 4 }}>
          {who} will read, edit and run files in {project}.
        </Txt>
      ) : null}
      <View style={{ gap: 8, marginTop: 12 }}>
        {options.map((o, i) => (
          <Pressable
            key={o.key}
            onPress={() => onAnswer(o.key, o.label)}
            accessibilityRole="button"
            accessibilityLabel={`Answer ${o.label}`}
            style={({ pressed }) => [
              s.btn,
              i === 0
                ? { backgroundColor: k.text, borderColor: "transparent" }
                : { backgroundColor: pressed ? k.lift : "transparent" },
              { opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <View style={[s.mark, i === 0 ? { borderColor: k.ink } : null]} />
            <Txt size={15} w="600" color={i === 0 ? k.ink : k.text} lines={2} style={{ flex: 1 }}>
              {o.label}
            </Txt>
          </Pressable>
        ))}
      </View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  dock: {
    marginHorizontal: 10,
    paddingHorizontal: 16,
    paddingTop: 14,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: `${k.amber}66`,
    backgroundColor: k.ink2,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: k.amber },
  // Left-aligned, a round mark first, like the question sheet's options (2026-12-03).
  btn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: k.line2,
    borderRadius: 18,
    paddingVertical: 13,
    paddingHorizontal: 16,
  },
  mark: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: k.line2 },
});
