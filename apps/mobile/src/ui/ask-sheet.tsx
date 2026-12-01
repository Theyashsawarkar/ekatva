/**
 * An agent asks you (dvarapala's ask_user, any agent: 2026-11-30): a sheet
 * that rises from the bottom over whatever screen you're on. It's the same
 * question as the laptop's window, and the first answer wins.
 *
 * Each question is a step: the question, its options as cards (round marks
 * pick one, square ticks pick several, "Recommended" where the agent says
 * so), and your own words under them. The button says what will be sent, so
 * a stray tap never answers. Swipe it down (or tap outside) to put it away:
 * it waits as a pill at the bottom, and a tap brings it back. Only "Dismiss"
 * tells the agent you won't answer.
 */
import type { AgentAsk, AskAnswer } from "@ekatva/protocol";
import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { errorText } from "./errors";
import { Icon } from "./icon";
import { closeOverlays, DOCK_STEP, Txt, toast, useDockSlot } from "./lac";
import { useApp, useLink, useRefreshWhile, useWatch, watchOf } from "./state";
import { font, k } from "./theme";

const REC = /\s*\(recommended\)\s*$/i;

export function AskSheets() {
  const { session, phase } = useApp();
  const link = useLink();
  const client = link.status === "online" ? session?.link.client : null;
  const asks = useWatch(
    "asks.pending",
    () => client?.asks.pending.query().catch(() => []) ?? null,
    watchOf(client?.asks.watch.subscribe),
    [client],
  );
  // Up on screen: asked again every few seconds, so an answer given on the
  // laptop takes it away even if the push was missed.
  useRefreshWhile(!!asks.data?.length, asks.reload);
  /** Put away (swiped down): shown as the pill until you tap it. */
  const [away, setAway] = useState<ReadonlySet<string>>(new Set());
  const list = asks.data ?? [];
  const a = list[0];
  if (!client || phase !== "ready" || !a) return null;
  const send = async (answers: AskAnswer[] | null) => {
    try {
      await client.asks.answer.mutate({ id: a.id, answers });
      toast(answers ? `Answered ${a.requester}` : "Dismissed");
      asks.reload();
      return true;
    } catch (e) {
      toast(errorText(e));
      asks.reload();
      return false;
    }
  };
  return (
    <AskSheet
      key={a.id}
      ask={a}
      more={list.length - 1}
      away={away.has(a.id)}
      setAway={(v) =>
        setAway((s) => {
          const n = new Set(s);
          if (v) n.add(a.id);
          else n.delete(a.id);
          return n;
        })
      }
      onSend={send}
    />
  );
}

function AskSheet({
  ask,
  more,
  away,
  setAway,
  onSend,
}: {
  ask: AgentAsk;
  more: number;
  away: boolean;
  setAway: (v: boolean) => void;
  onSend: (answers: AskAnswer[] | null) => Promise<boolean>;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const n = ask.questions.length;
  const [step, setStep] = useState(0);
  const [picks, setPicks] = useState<number[][]>(() => ask.questions.map(() => []));
  const [texts, setTexts] = useState<string[]>(() => ask.questions.map(() => ""));
  const [busy, setBusy] = useState(false);

  // 0: up; 1: down (off the screen). It rises when it opens or comes back.
  const shown = useRef(new Animated.Value(1)).current;
  const drag = useRef(new Animated.Value(0)).current;
  const first = useRef(true);
  const slot = useDockSlot(away ? `ask:${ask.id}` : null);
  useEffect(() => {
    if (away) return;
    // Over everything: an open sheet or menu would hide it.
    closeOverlays();
    if (first.current) {
      first.current = false;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
        () => undefined,
      );
    }
    shown.setValue(1);
    drag.setValue(0);
    Animated.spring(shown, {
      toValue: 0,
      useNativeDriver: true,
      damping: 24,
      stiffness: 230,
      mass: 0.9,
    }).start();
  }, [away, shown, drag]);
  /** Slides it down, then leaves the pill. */
  const putAway = () => {
    Keyboard.dismiss();
    Animated.timing(shown, { toValue: 1, duration: 240, useNativeDriver: true }).start(() =>
      setAway(true),
    );
  };

  const pan = usePanGesture({
    runOnJS: true,
    activeOffsetY: [-10, 10],
    failOffsetX: [-20, 20],
    onUpdate: (e) => drag.setValue(e.translationY > 0 ? e.translationY : e.translationY / 4),
    onDeactivate: (e) => {
      if (e.translationY > 110 || e.velocityY > 900) putAway();
      else Animated.spring(drag, { toValue: 0, useNativeDriver: true, damping: 20 }).start();
    },
  });

  const q = ask.questions[step];
  if (!q) return null;
  const mine = picks[step] ?? [];
  const typed = (texts[step] ?? "").trim();
  const ready = (i: number) => (picks[i]?.length ?? 0) > 0 || !!(texts[i] ?? "").trim();
  const last = step === n - 1;
  const missing = ask.questions.filter((_, i) => !ready(i)).length;

  const pick = (i: number) => {
    void Haptics.selectionAsync().catch(() => undefined);
    setPicks((all) =>
      all.map((p, s) =>
        s !== step ? p : q.multi ? (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]) : [i],
      ),
    );
    // Pick one: an option or your own words, not both.
    if (!q.multi) setTexts((all) => all.map((t, s) => (s === step ? "" : t)));
  };
  const write = (t: string) => {
    setTexts((all) => all.map((x, s) => (s === step ? t : x)));
    if (!q.multi && t.trim()) setPicks((all) => all.map((p, s) => (s === step ? [] : p)));
  };

  const label = (() => {
    if (!last) return ready(step) ? "Next" : "Next (skip for now)";
    if (missing) return `Answer ${missing} more`;
    if (n > 1) return "Send answers";
    if (q.multi) return `Answer · ${mine.length + (typed ? 1 : 0)} chosen`;
    const i = mine[0];
    if (i !== undefined) return `Answer: ${(q.options[i]?.label ?? "").replace(REC, "")}`;
    return "Send my answer";
  })();

  const go = async () => {
    if (!last) return setStep(step + 1);
    if (missing) return setStep(ask.questions.findIndex((_, i) => !ready(i)));
    setBusy(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    const ok = await onSend(
      ask.questions.map((_, i) => ({
        picks: picks[i] ?? [],
        text: (texts[i] ?? "").trim() || null,
      })),
    );
    if (!ok) setBusy(false);
  };
  const dismiss = async () => {
    setBusy(true);
    if (!(await onSend(null))) setBusy(false);
  };

  const ty = Animated.add(
    shown.interpolate({ inputRange: [0, 1], outputRange: [0, height] }),
    drag,
  );
  const shade = shown.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });

  if (away)
    return (
      <View
        pointerEvents="box-none"
        style={[StyleSheet.absoluteFill, { zIndex: 45, justifyContent: "flex-end" }]}
      >
        <Pressable
          onPress={() => setAway(false)}
          accessibilityRole="button"
          accessibilityLabel={`${ask.requester} asks you: ${ask.questions[0]?.question}. Answer`}
          style={({ pressed }) => [
            s.pill,
            { marginBottom: insets.bottom + 92 + slot * DOCK_STEP, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <View style={s.dot} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt size={12} w="600" color={k.amber}>
              {ask.requester} asks you{more ? ` · ${more + 1} waiting` : ""}
            </Txt>
            <Txt size={13.5} lines={1}>
              {ask.questions[0]?.question}
            </Txt>
          </View>
          <Txt size={13.5} w="600" color={k.ink} style={s.pillBtn}>
            Answer
          </Txt>
        </Pressable>
      </View>
    );

  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 45 }]} accessibilityViewIsModal>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: shade }]}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.62)" }]}
          onPress={putAway}
          accessibilityLabel="Put it away for now"
        />
      </Animated.View>
      <KeyboardAvoidingView
        behavior="padding"
        style={{ flex: 1, justifyContent: "flex-end" }}
        pointerEvents="box-none"
      >
        <Animated.View
          style={[s.sheet, { maxHeight: height * 0.9, transform: [{ translateY: ty }] }]}
        >
          <GestureDetector gesture={pan}>
            <View style={{ paddingHorizontal: 20, paddingTop: 10 }}>
              <View style={s.grab} />
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <View style={s.badge}>
                  <Txt w="700" size={15} color={k.amber}>
                    ?
                  </Txt>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt w="600" size={14.5} lines={1}>
                    {ask.requester} asks you
                  </Txt>
                  <Txt size={12} color={k.sub} lines={1}>
                    {n > 1 ? `${n} questions` : "A question"} · also on the laptop
                    {more ? ` · ${more} more after this` : ""}
                  </Txt>
                </View>
                <Pressable
                  onPress={putAway}
                  accessibilityRole="button"
                  accessibilityLabel="Put it away for now"
                  hitSlop={10}
                  style={s.round}
                >
                  <Icon name="down" size={18} color={k.sub} />
                </Pressable>
              </View>
              {n > 1 ? (
                <View style={{ flexDirection: "row", gap: 6, marginTop: 14 }}>
                  {ask.questions.map((x, i) => {
                    const on = i === step;
                    const done = ready(i);
                    return (
                      <Pressable
                        key={x.question}
                        onPress={() => setStep(i)}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: on }}
                        accessibilityLabel={`Question ${i + 1}, ${x.header}${done ? ", answered" : ""}`}
                        style={[
                          s.step,
                          {
                            borderColor: on ? k.line2 : k.line,
                            backgroundColor: on ? k.lift : "transparent",
                          },
                        ]}
                      >
                        <Txt size={12} w="600" color={done && !on ? k.sage : on ? k.text : k.sub}>
                          {done && !on ? "✓ " : `${i + 1} `}
                          {x.header || `Question ${i + 1}`}
                        </Txt>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          </GestureDetector>

          <ScrollView
            style={{ flexShrink: 1 }}
            contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 14, paddingBottom: 8 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {ask.reason && step === 0 ? (
              <Txt size={13} color={k.sub} style={{ lineHeight: 19, marginBottom: 10 }}>
                {ask.reason}
              </Txt>
            ) : null}
            <Txt size={11.5} w="600" color={k.mute} style={{ letterSpacing: 0.6 }}>
              {(q.header ? `${q.header} · ` : "").toUpperCase()}
              {q.multi ? "PICK ANY" : "PICK ONE"}
            </Txt>
            <Txt size={19} w="600" style={{ lineHeight: 26, marginTop: 6, marginBottom: 6 }}>
              {q.question}
            </Txt>
            {q.options.map((o, i) => {
              const on = mine.includes(i);
              const rec = REC.test(o.label);
              return (
                <Pressable
                  key={o.label}
                  onPress={() => pick(i)}
                  disabled={busy}
                  accessibilityRole={q.multi ? "checkbox" : "radio"}
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`${o.label.replace(REC, "")}${rec ? ", recommended" : ""}. ${o.description}`}
                  style={({ pressed }) => [
                    s.opt,
                    {
                      borderColor: on ? k.text : k.line,
                      backgroundColor: on || pressed ? k.lift : "transparent",
                    },
                  ]}
                >
                  <Mark on={on} multi={q.multi} />
                  <View style={{ flex: 1 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <Txt size={15} w="600">
                        {o.label.replace(REC, "")}
                      </Txt>
                      {rec ? (
                        <View style={s.rec}>
                          <Txt size={10.5} w="700" color={k.brass}>
                            Recommended
                          </Txt>
                        </View>
                      ) : null}
                    </View>
                    {o.description ? (
                      <Txt size={13} color={k.sub} style={{ marginTop: 3, lineHeight: 18 }}>
                        {o.description}
                      </Txt>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
            <TextInput
              value={texts[step] ?? ""}
              onChangeText={write}
              editable={!busy}
              placeholder={q.multi ? "Add your own…" : "Or type your own answer…"}
              placeholderTextColor={k.mute}
              multiline
              style={[s.input, { borderColor: typed ? k.text : k.line }]}
            />
          </ScrollView>

          <View style={[s.bar, { paddingBottom: 14 + insets.bottom }]}>
            {step > 0 ? (
              <Pressable
                onPress={() => setStep(step - 1)}
                disabled={busy}
                accessibilityRole="button"
                style={({ pressed }) => [
                  s.btn,
                  { backgroundColor: pressed ? k.lift : "transparent" },
                ]}
              >
                <Txt w="600" size={14.5}>
                  Back
                </Txt>
              </Pressable>
            ) : (
              <Pressable
                onPress={() => void dismiss()}
                disabled={busy}
                accessibilityRole="button"
                accessibilityHint="Tells the agent you won't answer"
                style={({ pressed }) => [
                  s.btn,
                  { backgroundColor: pressed ? k.lift : "transparent" },
                ]}
              >
                <Txt w="600" size={14.5} color={k.sub}>
                  Dismiss
                </Txt>
              </Pressable>
            )}
            <Pressable
              onPress={() => void go()}
              disabled={busy || (last && !missing && !ready(step))}
              accessibilityRole="button"
              accessibilityState={{ busy }}
              style={({ pressed }) => [
                s.btn,
                {
                  flex: 1,
                  backgroundColor: k.text,
                  borderColor: "transparent",
                  opacity: last && missing ? 0.55 : pressed || busy ? 0.8 : 1,
                },
              ]}
            >
              <Txt w="600" size={14.5} color={k.ink} lines={1}>
                {busy ? "Sending…" : label}
              </Txt>
            </Pressable>
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

function Mark({ on, multi }: { on: boolean; multi: boolean }) {
  return (
    <View
      style={{
        width: 22,
        height: 22,
        marginTop: 1,
        borderRadius: multi ? 7 : 11,
        borderWidth: 1.5,
        borderColor: on ? k.text : k.line2,
        backgroundColor: on ? k.text : "transparent",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {on ? (
        multi ? (
          <Icon name="check" size={14} color={k.ink} />
        ) : (
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: k.ink }} />
        )
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  sheet: {
    backgroundColor: k.ink2,
    borderTopWidth: 1,
    borderColor: k.line2,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
  },
  grab: {
    width: 40,
    height: 5,
    borderRadius: 99,
    backgroundColor: k.line2,
    alignSelf: "center",
    marginBottom: 14,
  },
  badge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: `${k.amber}80`,
    alignItems: "center",
    justifyContent: "center",
  },
  round: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: k.line2,
    alignItems: "center",
    justifyContent: "center",
  },
  step: { borderWidth: 1, borderRadius: 99, paddingHorizontal: 11, paddingVertical: 6 },
  opt: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    marginTop: 9,
  },
  rec: {
    borderWidth: 1,
    borderColor: `${k.brass}66`,
    borderRadius: 99,
    paddingHorizontal: 7,
    paddingVertical: 1,
  },
  input: {
    marginTop: 9,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: k.text,
    fontFamily: font.body,
    fontSize: 15,
    maxHeight: 120,
  },
  bar: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderColor: k.line,
  },
  btn: {
    borderWidth: 1,
    borderColor: k.line2,
    borderRadius: 99,
    paddingVertical: 14,
    paddingHorizontal: 20,
    alignItems: "center",
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: 14,
    padding: 10,
    paddingLeft: 14,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: `${k.amber}73`,
    backgroundColor: k.ink2,
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: k.amber },
  pillBtn: {
    backgroundColor: k.text,
    borderRadius: 99,
    paddingHorizontal: 14,
    paddingVertical: 8,
    overflow: "hidden",
  },
});
