/**
 * An agent wants to merge a pull request (sangam's pr_merge, 2026-12-01; the
 * design the user picked: ~/Documents/mockups/ekatva-sangam-approval-3.html).
 * A sheet that rises from the bottom over whatever screen you're on, the same
 * request as the laptop's popup: the first answer wins.
 *
 * Only what decides it: the PR, which branch goes into which, the latest
 * commit, every check with its state, the review and conflicts. Then Deny,
 * Merge (as the agent asked) or Squash merge instead; merging asks for your
 * fingerprint. Not ready (a check failed, a review missing): the merge
 * buttons rest and say why. Answered here or on the laptop, it goes at once.
 * Swipe it down to put it away: it waits as a pill, a tap brings it back.
 */
import type { MergeAsk, MergeMethod } from "@ekatva/protocol";
import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  KeyboardAvoidingView,
  Linking,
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
import { Icon, type IconName } from "./icon";
import { closeOverlays, DOCK_STEP, Txt, toast, useDockSlot } from "./lac";
import { useApp, useLink, useRefreshWhile, useWatch, watchOf } from "./state";
import { font, k } from "./theme";

const NAMES: Record<MergeMethod, string> = {
  merge: "Merge",
  squash: "Squash merge",
  rebase: "Rebase merge",
};

export function MergeSheets() {
  const { session, phase, confirm } = useApp();
  const link = useLink();
  const client = link.status === "online" ? session?.link.client : null;
  const merges = useWatch(
    "merges.pending",
    () => client?.merges.pending.query().catch(() => []) ?? null,
    watchOf(client?.merges.watch.subscribe),
    [client],
  );
  // Up on screen: asked again every few seconds, so an answer given on the
  // laptop takes it away even if the push was missed.
  useRefreshWhile(!!merges.data?.length, merges.reload);
  const [away, setAway] = useState<ReadonlySet<string>>(new Set());
  const list = merges.data ?? [];
  const m = list[0];
  if (!client || phase !== "ready" || !m) return null;
  const pr = `#${m.number}`;
  const answer = async (approve: boolean, method: MergeMethod | null, text: string | null) => {
    // Every yes acts as you on GitHub (a merge; a comment or a review, which
    // may count toward the branch's protection): the fingerprint first.
    if (approve) {
      const how = method ?? m.method;
      const ok = await confirm(
        m.kind === "merge"
          ? `${how === "squash" ? "Squash and merge" : how === "rebase" ? "Rebase and merge" : "Merge"} ${pr} into ${m.base}?`
          : m.kind === "comment"
            ? `Post this comment on ${pr}?`
            : `Submit this review of ${pr}?`,
      );
      if (!ok) return false;
    }
    try {
      await client.merges.answer.mutate({ id: m.id, approve, method, text });
      toast(
        !approve
          ? `Denied: ${m.requester} won't ${verbOf(m)} ${pr}`
          : m.kind === "merge"
            ? `${NAMES[method ?? m.method]} of ${pr} approved · ${m.requester} merges it`
            : `Approved · ${m.requester} ${m.kind === "comment" ? "posts the comment" : "submits the review"}`,
      );
      merges.reload();
      return true;
    } catch (e) {
      toast(errorText(e));
      merges.reload();
      return false;
    }
  };
  return (
    <MergeSheet
      key={m.id}
      m={m}
      more={list.length - 1}
      away={away.has(m.id)}
      setAway={(v) =>
        setAway((s) => {
          const n = new Set(s);
          if (v) n.add(m.id);
          else n.delete(m.id);
          return n;
        })
      }
      onAnswer={answer}
    />
  );
}

/** "1m 42s", "18s". */
const took = (s: number) =>
  s >= 60
    ? `${Math.floor(s / 60)}m ${String(Math.round(s % 60)).padStart(2, "0")}s`
    : `${Math.round(s)}s`;

/** "12 min ago", "3 h ago", "2 days ago". */
function ago(at: number | null, now: number): string {
  if (!at) return "";
  const min = Math.max(0, Math.round((now - at) / 60_000));
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

const LOOK: Record<MergeAsk["review"]["state"], { icon: IconName; color: string }> = {
  ok: { icon: "check", color: k.sage },
  no: { icon: "close", color: k.rose },
  wait: { icon: "clock", color: k.amber },
  none: { icon: "check", color: k.mute },
};

function MergeSheet({
  m,
  more,
  away,
  setAway,
  onAnswer,
}: {
  m: MergeAsk;
  more: number;
  away: boolean;
  setAway: (v: boolean) => void;
  onAnswer: (approve: boolean, method: MergeMethod | null, text: string | null) => Promise<boolean>;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  /** Which answer is on its way (its button spins): deny, or a method. */
  const [busy, setBusy] = useState<"deny" | MergeMethod | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // 0: up; 1: down (off the screen). It rises when it opens or comes back.
  const shown = useRef(new Animated.Value(1)).current;
  const drag = useRef(new Animated.Value(0)).current;
  const first = useRef(true);
  const slot = useDockSlot(away ? `merge:${m.id}` : null);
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
  const putAway = () =>
    Animated.timing(shown, { toValue: 1, duration: 240, useNativeDriver: true }).start(() =>
      setAway(true),
    );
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

  const left = Math.max(0, Math.round((m.expiresAt - now) / 1000));
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  const failed = m.checks.filter((c) => c.state === "no").length;
  const running = m.checks.filter((c) => c.state === "wait").length;
  const passed = m.checks.filter((c) => c.state === "ok").length;
  const summary = !m.checks.length
    ? { text: "none", color: k.mute }
    : failed
      ? { text: `${failed} failed${running ? ` · ${running} running` : ""}`, color: k.rose }
      : running
        ? { text: `${running} running · ${passed} passed`, color: k.amber }
        : { text: `${passed} of ${m.checks.length} passed`, color: k.sage };
  // Failed first, then running, then the rest: what matters on top.
  const order = { no: 0, wait: 1, ok: 2, none: 3 } as const;
  const checks = [...m.checks].sort((a, b) => order[a.state] - order[b.state]);
  // As the agent asked, and squash as the other (or a merge commit, when it asked squash).
  const alt: MergeMethod = m.method === "squash" ? "merge" : "squash";
  /** A comment's or review's text, as you may edit it before it goes. */
  const [draft, setDraft] = useState(m.text ?? "");
  const merge = m.kind === "merge";
  // Past its time, sangam has counted it a no: nothing to answer any more.
  const expired = left === 0;
  const can =
    !expired &&
    (merge ? (m.ready || m.auto) && !busy : !busy && (m.event === "approve" || !!draft.trim()));
  const go = async (approve: boolean, method: MergeMethod | null) => {
    setBusy(approve ? (method ?? m.method) : "deny");
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    const text = !merge && approve && draft !== (m.text ?? "") ? draft : null;
    if (!(await onAnswer(approve, method, text))) setBusy(null);
  };
  const n = `${m.commits} commit${m.commits === 1 ? "" : "s"}`;
  /** What lands, short enough for the button. */
  const lands = (how: MergeMethod) =>
    how === "squash" ? "into 1 commit" : how === "rebase" ? `${n}, rebased` : `${n} + merge`;
  const SHORT: Record<MergeMethod, string> = { merge: "Merge", squash: "Squash", rebase: "Rebase" };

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
          accessibilityLabel={`${m.requester} wants to ${verbOf(m)} ${m.repo}#${m.number}. Answer`}
          style={({ pressed }) => [
            s.pill,
            { marginBottom: insets.bottom + 92 + slot * DOCK_STEP, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Icon name="merge" size={18} color={k.amber} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt size={12} w="600" color={k.amber}>
              {m.requester} wants to {verbOf(m)}
              {more ? ` · ${more + 1} waiting` : ""}
            </Txt>
            <Txt size={13.5} lines={1}>
              {m.head} → {m.base}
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
          style={[s.sheet, { maxHeight: height * 0.92, transform: [{ translateY: ty }] }]}
        >
          <GestureDetector gesture={pan}>
            <View style={{ paddingHorizontal: 18, paddingTop: 10, gap: 10 }}>
              <View style={s.grab} />
              <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                <Icon name="agents" size={16} color={k.steel} />
                <Txt size={13} w="600" color={k.steel} style={{ flex: 1 }} lines={1}>
                  {m.requester} wants to {m.auto ? "auto-merge" : verbOf(m)}
                </Txt>
                <Icon name="clock" size={14} color={k.amber} />
                <Txt mono size={12} color={expired ? k.rose : k.amber}>
                  {expired ? "expired" : clock}
                </Txt>
              </View>
              <Txt display w="700" size={19} style={{ lineHeight: 24 }}>
                {m.title || `${m.repo}#${m.number}`}{" "}
                <Txt display w="600" size={19} color={k.mute}>
                  #{m.number}
                </Txt>
              </Txt>
              {m.reason ? (
                <Txt size={12.5} color={k.sub} lines={2}>
                  You asked: “{m.reason}”
                </Txt>
              ) : null}
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={[s.br, { flexShrink: 1 }]}>
                  <Icon name="branch" size={15} color={k.text} />
                  <Txt mono size={12.5} lines={1} style={{ flexShrink: 1 }}>
                    {m.head}
                  </Txt>
                </View>
                <Icon name="right" size={16} color={k.mute} />
                <View style={[s.br, { borderColor: `${k.rose}8c` }]}>
                  <Icon name="merge" size={15} color={k.rose} />
                  <Txt mono size={12.5} color={k.rose} lines={1}>
                    {m.base}
                  </Txt>
                </View>
              </View>
            </View>
          </GestureDetector>

          <ScrollView
            // Shrinks first when the keyboard is up: the title and the buttons stay.
            style={{ flexGrow: 0, flexShrink: 1 }}
            contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 12, gap: 10 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {!merge ? <TextBody m={m} draft={draft} setDraft={setDraft} /> : null}
            {merge && m.latest ? (
              <View style={s.section}>
                <View style={s.sh}>
                  <Icon name="commit" size={14} color={k.mute} />
                  <Txt size={11.5} w="600" color={k.mute} style={s.caps}>
                    Latest commit
                  </Txt>
                  <Txt size={12} color={k.mute} style={{ marginLeft: "auto" }}>
                    {m.commits} commit{m.commits === 1 ? "" : "s"}
                  </Txt>
                </View>
                <View style={{ flexDirection: "row", gap: 10, padding: 12, paddingTop: 10 }}>
                  <Txt mono size={12} color={k.brass2} style={s.sha}>
                    {m.latest.sha}
                  </Txt>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Txt w="600" size={14} lines={2}>
                      {m.latest.headline}
                    </Txt>
                    <Txt size={12} color={k.sub}>
                      {[m.latest.author, ago(m.latest.at, now)].filter(Boolean).join(" · ")}
                    </Txt>
                  </View>
                </View>
              </View>
            ) : null}

            {merge ? (
              <>
                <View style={s.section}>
                  <View style={s.sh}>
                    <Icon name="shield" size={14} color={k.mute} />
                    <Txt size={11.5} w="600" color={k.mute} style={s.caps}>
                      Checks
                    </Txt>
                    <Txt size={12} w="600" color={summary.color} style={{ marginLeft: "auto" }}>
                      {summary.text}
                    </Txt>
                  </View>
                  {checks.map((c, i) => {
                    const look = LOOK[c.state];
                    const log = c.state === "no" && c.url;
                    return (
                      <Pressable
                        // biome-ignore lint/suspicious/noArrayIndexKey: two checks may share a name
                        key={`${c.name}-${i}`}
                        disabled={!c.url}
                        onPress={() => c.url && void Linking.openURL(c.url)}
                        accessibilityRole={c.url ? "link" : undefined}
                        accessibilityLabel={`${c.name}: ${c.state === "ok" ? "passed" : c.state === "no" ? "failed" : c.state === "wait" ? "running" : "no result"}`}
                        style={({ pressed }) => [
                          s.check,
                          i ? s.hair : null,
                          c.state === "no" ? { backgroundColor: `${k.rose}14` } : null,
                          pressed ? { backgroundColor: k.lift } : null,
                        ]}
                      >
                        {c.state === "wait" ? (
                          <Icon name="spin" size={16} color={k.amber} />
                        ) : (
                          <Icon name={look.icon} size={16} color={look.color} />
                        )}
                        <Txt
                          size={13.5}
                          color={c.state === "no" ? k.rose : k.text}
                          lines={1}
                          style={{ flex: 1 }}
                        >
                          {c.name}
                        </Txt>
                        <Txt mono size={11.5} color={log ? k.rose : k.mute}>
                          {log
                            ? "log ›"
                            : c.state === "wait"
                              ? "running"
                              : c.seconds !== null
                                ? took(c.seconds)
                                : ""}
                        </Txt>
                      </Pressable>
                    );
                  })}
                </View>

                <View
                  style={{ flexDirection: "row", flexWrap: "wrap", gap: 14, paddingHorizontal: 2 }}
                >
                  {[m.review, m.conflicts].map((f) => (
                    <View
                      key={f.text}
                      style={{ flexDirection: "row", alignItems: "center", gap: 5 }}
                    >
                      <Icon name={LOOK[f.state].icon} size={15} color={LOOK[f.state].color} />
                      <Txt size={12.5} color={f.state === "none" ? k.mute : LOOK[f.state].color}>
                        {f === m.review && f.state === "none"
                          ? "No review needed"
                          : f.text.replace(/^Review: /, "")}
                      </Txt>
                    </View>
                  ))}
                  {m.deleteBranch ? (
                    <Txt size={12.5} color={k.mute}>
                      branch deleted after
                    </Txt>
                  ) : null}
                </View>
              </>
            ) : null}
          </ScrollView>

          <View
            style={{
              paddingHorizontal: 18,
              paddingTop: 12,
              paddingBottom: insets.bottom + 16,
              gap: 10,
            }}
          >
            {expired ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                <Icon name="clock" size={15} color={k.rose} />
                <Txt size={12.5} color={k.rose} style={{ flex: 1 }}>
                  Expired: counted as a no. {m.requester} can ask again.
                </Txt>
              </View>
            ) : merge && !m.ready ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                <Icon name="warn" size={15} color={k.rose} />
                <Txt size={12.5} color={k.rose} style={{ flex: 1 }}>
                  {m.auto
                    ? `Not ready yet (${m.whyNot ?? "waiting"}): it merges by itself once it is`
                    : `Not ready: ${m.whyNot ?? "GitHub would refuse it now"}`}
                </Txt>
              </View>
            ) : null}
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Pressable
                onPress={() => void go(false, null)}
                disabled={!!busy || expired}
                accessibilityRole="button"
                accessibilityLabel={`Deny: ${m.requester} won't ${verbOf(m)}`}
                style={({ pressed }) => [
                  s.deny,
                  pressed ? { backgroundColor: `${k.rose}1f` } : null,
                ]}
              >
                <Icon name={busy === "deny" ? "spin" : "deny"} size={19} color={k.rose} />
                <Txt w="700" size={15.5} color={k.rose}>
                  Deny
                </Txt>
              </Pressable>
              {!merge ? (
                <Answer
                  icon={m.kind === "comment" ? "chat" : m.event === "approve" ? "check" : "pencil"}
                  label={actionOf(m)}
                  sub={m.kind === "comment" ? "post the comment" : "submit the review"}
                  filled
                  busy={busy === m.method}
                  disabled={!can}
                  onPress={() => void go(true, null)}
                />
              ) : (
                <Answer
                  icon="merge"
                  label={m.auto ? "Auto-merge" : SHORT[m.method]}
                  sub={m.auto ? "once it's ready" : `as asked · ${lands(m.method)}`}
                  filled
                  busy={busy === m.method}
                  disabled={!can}
                  onPress={() => void go(true, null)}
                />
              )}
              {!merge || m.auto ? null : (
                <Answer
                  icon={alt === "squash" ? "squash" : "merge"}
                  label={SHORT[alt]}
                  sub={lands(alt)}
                  busy={busy === alt}
                  disabled={!can}
                  onPress={() => void go(true, alt)}
                />
              )}
            </View>
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

/** What the agent wants to do to the PR, as a verb: "merge", "comment on", "approve"… */
function verbOf(m: MergeAsk): string {
  if (m.kind === "comment") return "comment on";
  if (m.kind === "review")
    return m.event === "approve"
      ? "approve"
      : m.event === "request_changes"
        ? "request changes on"
        : "review";
  return "merge";
}

/** The button that says yes to a comment or review: what happens then. */
function actionOf(m: MergeAsk): string {
  if (m.kind === "comment") return "Post";
  return m.event === "approve"
    ? "Approve"
    : m.event === "request_changes"
      ? "Request changes"
      : "Submit";
}

/**
 * A comment's or review's text, editable before it goes (as Edit in the
 * laptop's popup), and who GitHub tells. Public on the PR.
 */
function TextBody({
  m,
  draft,
  setDraft,
}: {
  m: MergeAsk;
  draft: string;
  setDraft: (t: string) => void;
}) {
  const optional = m.kind === "review" && m.event === "approve";
  return (
    <View style={{ gap: 8 }}>
      <View style={s.section}>
        <View style={s.sh}>
          <Icon name="pencil" size={14} color={k.mute} />
          <Txt size={11.5} w="600" color={k.mute} style={s.caps}>
            {m.kind === "comment" ? "The comment" : "The review"}
          </Txt>
          <Txt
            size={12}
            color={draft !== (m.text ?? "") ? k.amber : k.mute}
            style={{ marginLeft: "auto" }}
          >
            {draft !== (m.text ?? "") ? "edited by you" : "tap to edit"}
          </Txt>
        </View>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          multiline
          placeholder={optional ? "Optional: a note with the approval" : "What it says"}
          placeholderTextColor={k.mute}
          accessibilityLabel={m.kind === "comment" ? "The comment's text" : "The review's text"}
          style={s.text}
        />
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, paddingHorizontal: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <Icon name="globe" size={14} color={k.amber} />
          <Txt size={12.5} color={k.amber}>
            public on the PR
          </Txt>
        </View>
        {m.notify.length ? (
          <Txt size={12.5} color={k.sub} lines={1} style={{ flexShrink: 1 }}>
            notifies {m.notify.length > 2 ? `${m.notify.length} people` : m.notify.join(", ")}
          </Txt>
        ) : null}
        {m.kind === "review" && m.event === "request_changes" ? (
          <Txt size={12.5} color={k.rose}>
            blocks the merge until resolved
          </Txt>
        ) : null}
      </View>
    </View>
  );
}

/** One way to merge: an icon and its name (what lands is for screen readers). */
function Answer({
  icon,
  label,
  sub,
  filled,
  busy,
  disabled,
  onPress,
}: {
  icon: IconName;
  label: string;
  sub: string;
  filled?: boolean;
  /** Its answer is on the way: a spinner where the icon was. */
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const ink = filled ? k.ink : k.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${sub}`}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        s.answer,
        filled ? { backgroundColor: k.text, borderColor: k.text } : null,
        { opacity: disabled && !busy ? 0.38 : pressed ? 0.85 : 1 },
      ]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Icon name={busy ? "spin" : icon} size={18} color={ink} />
        <Txt w="700" size={15.5} color={ink} lines={1}>
          {label}
        </Txt>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  sheet: {
    flexShrink: 1,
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
    marginBottom: 4,
  },
  br: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: k.line2,
  },
  section: { borderWidth: 1, borderColor: k.line, borderRadius: 20, overflow: "hidden" },
  sh: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderColor: k.line,
  },
  caps: { letterSpacing: 0.6, textTransform: "uppercase" },
  sha: {
    borderWidth: 1,
    borderColor: k.line2,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
    alignSelf: "flex-start",
    overflow: "hidden",
  },
  check: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  hair: { borderTopWidth: 1, borderColor: k.line },
  text: {
    color: k.text,
    fontFamily: font.body,
    fontSize: 14.5,
    lineHeight: 21,
    minHeight: 96,
    maxHeight: 220,
    paddingHorizontal: 14,
    paddingVertical: 12,
    textAlignVertical: "top",
  },
  deny: {
    height: 54,
    paddingHorizontal: 16,
    borderRadius: 27,
    borderWidth: 1,
    borderColor: `${k.rose}66`,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  answer: {
    flex: 1,
    height: 54,
    borderRadius: 27,
    borderWidth: 1,
    borderColor: k.line2,
    alignItems: "center",
    justifyContent: "center",
    gap: 1,
    paddingHorizontal: 8,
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
    borderColor: `${k.rose}73`,
    backgroundColor: k.ink2,
  },
  pillBtn: {
    backgroundColor: k.text,
    borderRadius: 99,
    paddingHorizontal: 14,
    paddingVertical: 8,
    overflow: "hidden",
  },
});
