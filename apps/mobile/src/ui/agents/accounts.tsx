/**
 * Claude accounts (vesha) on Agents (2026-11-30,
 * ~/Documents/mockups/ekatva-usage-tile.html): the account in use as twin
 * rings, amber close to a limit and red at one (one tap to switch to the one
 * with the most room, resuming it first if every other is paused), and the
 * sheet with every account. All of it straight to vesha on the
 * laptop, not through an agent, so it works with every agent at its limit.
 */
import type { Account, AccountLimit, Accounts } from "@ekatva/protocol";
import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { Animated, Easing, Pressable, StyleSheet, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { h } from "../home/parts";
import { Txt } from "../lac";
import { k } from "../theme";

/** "7 pm", "Fri", "in 40 min": when a limit resets. */
export function resets(at: number | null, now: number): string {
  if (!at) return "not started";
  const d = new Date(at);
  const mins = Math.round((at - now) / 60_000);
  if (mins <= 0) return "now";
  if (mins < 60) return `in ${mins} min`;
  if (mins < 20 * 60) {
    const h = d.getHours();
    const m = d.getMinutes();
    const hh = h % 12 || 12;
    return `${hh}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
  }
  return d.toLocaleDateString(undefined, { weekday: "short" });
}

const full = (l: AccountLimit | null) => (l?.pct ?? 0) >= 100;
const room = (a: Account) => Math.max(a.fiveHour?.pct ?? 0, a.week?.pct ?? 0);

/** Out of usage: which limit ran out, if any. */
export function outOf(a: Account): "5-hour" | "weekly" | null {
  return full(a.fiveHour) ? "5-hour" : full(a.week) ? "weekly" : null;
}

/** The account to move to: not at a limit, unpaused first, the most room. */
export function bestOther(s: Accounts): Account | null {
  const others = s.accounts.filter((a) => !a.active && !outOf(a));
  others.sort((a, b) => Number(a.paused) - Number(b.paused) || room(a) - room(b));
  return others[0] ?? null;
}

export function Bar({ label, l, now }: { label: string; l: AccountLimit | null; now: number }) {
  const pct = Math.max(0, Math.min(100, l?.pct ?? 0));
  const color = pct >= 100 ? k.rose : pct >= 80 ? k.amber : k.text;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 5 }}>
        <Txt size={11} color={k.sub}>
          {label}{" "}
          <Txt size={11} w="600" color={pct >= 80 ? color : k.text}>
            {l?.pct == null ? "–" : `${pct}%`}
          </Txt>
        </Txt>
        <Txt size={11} color={k.mute}>
          {resets(l?.resetsAt ?? null, now)}
        </Txt>
      </View>
      <View style={{ height: 5, borderRadius: 3, backgroundColor: k.lift, overflow: "hidden" }}>
        <View
          style={{ width: `${pct}%`, height: "100%", borderRadius: 3, backgroundColor: color }}
        />
      </View>
    </View>
  );
}

/** Each limit's last shown share, so a ring fills from where it was, not from zero. */
const shownPct = new Map<string, number>();

const R = 22;
const C = 2 * Math.PI * R;
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** One limit as a ring (like a watch's activity ring), its share and when it resets. */
function Ring({
  id,
  pct,
  color,
  label,
}: {
  id: string;
  pct: number;
  color: string;
  label: string;
}) {
  const v = useRef(new Animated.Value(shownPct.get(id) ?? 0)).current;
  useEffect(() => {
    shownPct.set(id, pct);
    Animated.timing(v, {
      toValue: pct,
      duration: 650,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [id, pct, v]);
  const offset = v.interpolate({ inputRange: [0, 100], outputRange: [C, 0], extrapolate: "clamp" });
  return (
    <View style={u.ringBox}>
      <Svg width={54} height={54} viewBox="0 0 54 54" style={{ transform: [{ rotate: "-90deg" }] }}>
        <Circle cx={27} cy={27} r={R} fill="none" stroke={k.lift} strokeWidth={6} />
        <AnimatedCircle
          cx={27}
          cy={27}
          r={R}
          fill="none"
          stroke={color}
          strokeWidth={6}
          strokeLinecap="round"
          strokeDasharray={`${C} ${C}`}
          strokeDashoffset={offset}
        />
      </Svg>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt display w="700" size={28} color={color} style={u.num}>
          {pct}
          <Txt w="600" size={14} color={k.sub}>
            %
          </Txt>
        </Txt>
        <Txt size={11.5} color={k.sub} lines={1}>
          {label}
        </Txt>
      </View>
    </View>
  );
}

const tone = (pct: number) => (pct >= 100 ? k.rose : pct >= 80 ? k.amber : k.text);

/**
 * The Claude account in use, as twin rings (2026-11-30,
 * ~/Documents/mockups/ekatva-usage-tile.html option 1): the 5-hour and the
 * weekly limit with when each resets, the other accounts in a line under
 * them. Close to a limit it turns amber and offers the switch; out of one,
 * red. Tap: every account.
 */
export function UsageTile({
  s,
  now,
  onUse,
  busy,
}: {
  s: Accounts;
  now: number;
  onUse: (name: string) => void;
  busy: boolean;
}) {
  const a = s.accounts.find((x) => x.active) ?? null;
  if (!a) return null;
  const five = Math.max(0, Math.min(100, a.fiveHour?.pct ?? 0));
  const week = Math.max(0, Math.min(100, a.week?.pct ?? 0));
  const worst = Math.max(five, week);
  const out = outOf(a);
  const near = !out && worst >= 80;
  // vesha's own pick for the next switch, else the one with the most room.
  const next = s.accounts.find((x) => x.next && !x.active) ?? null;
  const to = next ?? bestOther(s);
  const color = out ? k.rose : near ? k.amber : null;
  const others = s.accounts.filter((x) => !x.active && x !== next);
  const say = out
    ? `Hit its ${out} limit · ${resets((out === "5-hour" ? a.fiveHour : a.week)?.resetsAt ?? null, now)}`
    : near && s.auto && to
      ? `Switches to ${to.name} at ${s.switchAt ?? 95}%`
      : `${a.plan} · Claude`;
  return (
    <Pressable
      onPress={() => router.push("/accounts")}
      accessibilityRole="button"
      accessibilityLabel={`Claude account ${a.name}: ${five}% of 5 hours, ${week}% of the week. ${say}. Every account`}
      style={({ pressed }) => [
        h.tile,
        {
          padding: 14,
          marginBottom: 10,
          borderColor: color ? `${color}73` : k.line,
          backgroundColor: pressed ? k.lift : k.ink2,
        },
      ]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={u.ib}>
          <Txt w="700" size={14} color={color ?? k.text}>
            {(a.name[0] ?? "?").toUpperCase()}
          </Txt>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt w="600" size={15} lines={1}>
            {a.name}
          </Txt>
          <Txt size={12} color={color ?? k.sub} lines={1}>
            {say}
          </Txt>
        </View>
        {(out || near) && to ? (
          <Pressable
            onPress={() => onUse(to.name)}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={
              to.paused ? `Resume ${to.name} and switch to it` : `Switch to ${to.name}`
            }
            hitSlop={6}
            style={({ pressed }) => [
              u.switch,
              out
                ? { backgroundColor: k.text, borderColor: "transparent" }
                : { backgroundColor: pressed ? k.lift : "transparent" },
              { opacity: busy ? 0.5 : 1 },
            ]}
          >
            <Txt w="600" size={12.5} color={out ? k.ink : k.text}>
              {busy ? "Switching…" : "Switch"}
            </Txt>
          </Pressable>
        ) : s.auto !== null ? (
          <View style={u.chip}>
            <View
              style={{
                width: 7,
                height: 7,
                borderRadius: 4,
                backgroundColor: s.auto ? k.sage : k.mute,
              }}
            />
            <Txt size={11} w="600" color={k.sub}>
              {s.auto ? "Auto-switch" : "Auto-switch off"}
            </Txt>
          </View>
        ) : null}
      </View>
      <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
        <Ring
          id={`${a.name}-5h`}
          pct={five}
          color={tone(five)}
          label={`5 hours · ${resets(a.fiveHour?.resetsAt ?? null, now)}`}
        />
        <Ring
          id={`${a.name}-wk`}
          pct={week}
          color={tone(week)}
          label={`week · ${resets(a.week?.resetsAt ?? null, now)}`}
        />
      </View>
      {next || others.length ? (
        <View style={u.foot}>
          {next ? (
            <View
              style={u.next}
              accessible
              accessibilityLabel={`${s.auto ? "Auto-switch goes" : "Next up"}: ${next.name}${next.nextAt ? `, from ${resets(next.nextAt, now)}` : ""}`}
            >
              <Txt size={11.5} w="600" color={s.auto ? k.sage : k.sub}>
                → Next
              </Txt>
              <Txt size={12} w="600" lines={1}>
                {next.name}
              </Txt>
              <Txt size={11.5} color={k.sub}>
                {next.nextAt
                  ? `from ${resets(next.nextAt, now)}`
                  : `${Math.max(next.fiveHour?.pct ?? 0, next.week?.pct ?? 0)}%`}
              </Txt>
            </View>
          ) : null}
          <Txt size={12} color={k.mute} lines={1} style={{ flex: 1 }}>
            {others
              .map((x) =>
                x.paused
                  ? `${x.name} paused`
                  : outOf(x)
                    ? `${x.name} at its limit`
                    : `${x.name} ${x.fiveHour?.pct ?? 0}%`,
              )
              .join("  ·  ")}
          </Txt>
        </View>
      ) : null}
    </Pressable>
  );
}

const u = StyleSheet.create({
  ib: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: k.plum,
    alignItems: "center",
    justifyContent: "center",
  },
  ringBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: k.plum,
    borderRadius: 20,
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  num: { letterSpacing: -1.1, lineHeight: 30, fontVariant: ["tabular-nums"] },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: k.line,
    borderRadius: 99,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  foot: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 },
  next: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: k.line,
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  switch: {
    borderWidth: 1,
    borderColor: k.line2,
    borderRadius: 99,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
});

export function Initial({ name }: { name: string }) {
  return (
    <View
      style={{
        width: 34,
        height: 34,
        borderRadius: 17,
        borderWidth: 1,
        borderColor: k.line2,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Txt w="700" size={14}>
        {(name[0] ?? "?").toUpperCase()}
      </Txt>
    </View>
  );
}
