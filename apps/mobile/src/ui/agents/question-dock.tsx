/**
 * A question on the agent's screen (a permission, "trust this folder?"),
 * docked at the bottom where the message box was (2026-11-30). Drawn like the
 * question sheet (2026-12-14): what it's about, the question, the options as
 * rows; a tap picks, the button (which says the answer) sends, so a stray
 * tap never answers. Claude's folder-trust question is said plainly, Yes first.
 */
import type { Question } from "@ekatva/protocol";
import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import { Animated, ScrollView, StyleSheet, View } from "react-native";
import { Txt } from "../lac";
import { k } from "../theme";
import { AnswerButton, OptionRow, QuestionContext } from "./question-parts";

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
  /** Sends `key` for the question whose hash is `hash` (the one you saw). */
  onAnswer: (key: string, label: string, hash: string) => Promise<unknown> | undefined;
}) {
  const rise = useRef(new Animated.Value(0)).current;
  const [pick, setPick] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: rises again for each new question
  useEffect(() => {
    setPick(null);
    setBusy(false);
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
  // Trust: Yes first. Anything else: as the agent lists them.
  const options = trust
    ? [
        {
          key: trust.yes,
          label: "Yes, I trust this folder",
          description: `${who} will read, edit and run files in ${project}`,
        },
        { key: trust.no, label: "No, exit", description: "" },
      ]
    : q.options.map((o) => ({ ...o, description: "" }));
  const chosen = pick === null ? null : options[pick];
  const send = () => {
    if (!chosen) return;
    setBusy(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    void Promise.resolve(onAnswer(chosen.key, chosen.label, q.hash)).finally(() => setBusy(false));
  };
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
      <ScrollView
        style={{ maxHeight: 420, marginTop: 10 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <QuestionContext context={q.context} lines={8} />
        <Txt w="600" size={17} style={{ lineHeight: 24 }}>
          {trust ? "Trust this folder?" : q.text}
        </Txt>
        {options.map((o, i) => (
          <OptionRow
            key={o.key}
            label={o.label}
            description={o.description}
            on={pick === i}
            disabled={busy}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => undefined);
              setPick(i);
            }}
          />
        ))}
      </ScrollView>
      <View style={{ flexDirection: "row", marginTop: 12 }}>
        <AnswerButton
          label={chosen ? `Answer: ${chosen.label}` : "Pick an answer"}
          busy={busy}
          disabled={!chosen}
          onPress={send}
        />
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
});
