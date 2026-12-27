/**
 * An agent at work, as it happens (2026-12-14). The chat used to show your
 * messages and its finished replies only, so while it worked nothing moved
 * until a whole reply landed. Now the turn it's on is drawn live at the
 * bottom: the steps it has taken (each as it starts, the running one
 * spinning), the reply it's writing (from its screen, until its history has
 * it), and what it's doing now. And what waits for it, one message a row.
 */
import type { AgentItem } from "@ekatva/protocol";
import { useEffect, useRef } from "react";
import { Animated, Easing, Pressable, View } from "react-native";
import { Txt } from "../lac";
import { Markdown } from "../markdown";
import { k } from "../theme";
import { Spin } from "./parts";
import { type LoadOutput, Steps } from "./rows";

type Tool = Extract<AgentItem, { kind: "tool" }>;

/** A soft pulse: something is being written. */
function Pulse() {
  const v = useRef(new Animated.Value(0.35)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, {
          toValue: 1,
          duration: 700,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(v, {
          toValue: 0.35,
          duration: 700,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <Animated.View
      style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: k.sage, opacity: v }}
    />
  );
}

/** The turn it's on: its steps, what it's writing, what it's doing now. */
export function LiveTurn({
  who,
  working,
  steps,
  writing,
  status,
  background,
  load,
}: {
  who: string;
  working: boolean;
  steps: Tool[];
  writing: string | null;
  status: string | null;
  background: { name: string; activity: string }[];
  load: LoadOutput;
}) {
  if (!working && !writing) return null;
  return (
    <View style={{ gap: 12, paddingTop: 8 }} accessibilityLiveRegion="polite">
      {working && steps.length ? <Steps items={steps} load={load} /> : null}
      {writing ? (
        <View style={{ gap: 6 }}>
          <Markdown text={writing} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Pulse />
            <Txt size={13} color={k.sage}>
              Writing…
            </Txt>
          </View>
        </View>
      ) : null}
      {working ? (
        <View
          style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
          accessibilityLabel={`${who} is working: ${status ?? "thinking"}`}
        >
          <Spin size={16} />
          <Txt size={14.5} color={k.sage} lines={1} style={{ flex: 1 }}>
            {status ?? (writing ? "Writing" : "Thinking")}
          </Txt>
        </View>
      ) : null}
      {background.map((b) => (
        <Txt key={b.name} size={13.5} color={k.sub} lines={1} style={{ marginLeft: 26 }}>
          <Txt size={13.5} w="600">
            {b.name}
          </Txt>{" "}
          {b.activity}
        </Txt>
      ))}
    </View>
  );
}

/**
 * What waits for it: each message its own row, numbered in the order it
 * takes them, in full words (three lines each), and Send now.
 */
export function Queued({
  items,
  who,
  onSendNow,
}: {
  items: string[];
  who: string;
  onSendNow: () => void;
}) {
  if (!items.length) return null;
  const He = who === "it" ? "It" : who;
  return (
    <View
      style={{
        borderRadius: 20,
        borderWidth: 1,
        borderColor: `${k.amber}66`,
        backgroundColor: k.ink2,
        paddingVertical: 12,
        paddingHorizontal: 14,
        gap: 10,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Txt size={14} w="700" color={k.amber}>
            {items.length === 1 ? "1 message waiting" : `${items.length} messages waiting`}
          </Txt>
          <Txt size={13} color={k.sub}>
            {He} reads {items.length === 1 ? "it" : "them"} when this step is done
          </Txt>
        </View>
        <Pressable
          onPress={onSendNow}
          accessibilityRole="button"
          accessibilityLabel={`Send now: ${who} stops what it's doing and reads ${items.length === 1 ? "it" : "them"}`}
          hitSlop={6}
          style={({ pressed }) => ({
            borderRadius: 99,
            paddingHorizontal: 15,
            paddingVertical: 9,
            backgroundColor: k.amber,
            opacity: pressed ? 0.8 : 1,
          })}
        >
          <Txt size={13.5} w="700" color={k.ink}>
            Send now
          </Txt>
        </Pressable>
      </View>
      {items.map((text, i) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: the queue's order is its identity
          key={i}
          style={{
            flexDirection: "row",
            gap: 10,
            alignItems: "flex-start",
            backgroundColor: k.plum,
            borderRadius: 14,
            paddingVertical: 9,
            paddingHorizontal: 11,
          }}
        >
          <View
            style={{
              width: 22,
              height: 22,
              borderRadius: 11,
              borderWidth: 1,
              borderColor: `${k.amber}99`,
              alignItems: "center",
              justifyContent: "center",
              marginTop: 1,
            }}
          >
            <Txt size={12} w="700" color={k.amber}>
              {i + 1}
            </Txt>
          </View>
          <Txt size={14.5} color={k.text} lines={3} style={{ flex: 1, lineHeight: 21 }}>
            {text}
          </Txt>
        </View>
      ))}
    </View>
  );
}
