import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, View } from "react-native";
import { errorText } from "../errors";
import { Icon } from "../icon";
import { Btn, Txt } from "../lac";
import { useApp, useLaptop, useLink } from "../state";
import { font, k } from "../theme";

/** "4 min ago", "2 h ago", "yesterday"… */
function ago(t: number | null, now: number): string | null {
  if (!t) return null;
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return s < 172800 ? "yesterday" : `${Math.round(s / 86400)} days ago`;
}

/** Five dots between the phone and the laptop: lit in turn while connecting. */
function Line({ broken }: { broken: boolean }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (broken) return;
    const run = Animated.loop(
      Animated.timing(t, { toValue: 1, duration: 1400, useNativeDriver: true }),
    );
    run.start();
    return () => run.stop();
  }, [broken, t]);
  const dot = (i: number) => {
    if (broken)
      return (
        <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: k.line }} />
      );
    // Each dot brightens as the wave passes it, left to right.
    const at = i / 5;
    const opacity = t.interpolate({
      inputRange: [0, Math.max(0, at - 0.01), at + 0.1, Math.min(1, at + 0.3), 1],
      outputRange: [0.25, 0.25, 1, 0.25, 0.25],
      extrapolate: "clamp",
    });
    return (
      <Animated.View
        key={i}
        style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: k.brass, opacity }}
      />
    );
  };
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 7,
        width: 104,
        justifyContent: "center",
      }}
    >
      {broken ? (
        <>
          {dot(0)}
          {dot(1)}
          <Txt w="700" size={15} color={k.rose}>
            ×
          </Txt>
          {dot(3)}
          {dot(4)}
        </>
      ) : (
        [0, 1, 2, 3, 4].map(dot)
      )}
    </View>
  );
}

/**
 * The connecting screen (ui/connecting-cover.tsx puts it over every screen) while the phone isn't linked (2026-11-28, ~/Documents/mockups/ekatva-connecting.html,
 * option 1): the phone and the laptop, and the line between them, travelling
 * while it connects, broken when it can't. When it can't: when it last saw the
 * laptop, the next try, Try now, and what the phone keeps on its own (the log).
 */
export function LinkWait({
  actions = [],
}: {
  /** More it offers once it can't reach the laptop (the cover: the tunnel address, pair again). */
  actions?: { label: string; onPress: () => void }[];
}) {
  const { session } = useApp();
  const link = useLink();
  const laptop = useLaptop();
  const name = laptop?.name ?? "the laptop";
  const offline = link.status === "offline";
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!offline) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [offline]);

  const seen = ago(laptop?.lastSeen ?? null, now);
  const retryAt = offline ? link.retryAt : null;
  const next = retryAt ? Math.max(0, Math.ceil((retryAt - now) / 1000)) : null;
  const why = offline && link.error ? errorText(link.error) : null;
  const sub = offline
    ? [seen ? `Last seen ${seen}` : null, next != null ? `next try in ${next} s` : null]
        .filter(Boolean)
        .join(" · ") || "Not connected"
    : "Trying the same Wi-Fi, then the tunnel";

  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 28,
        paddingBottom: 24,
      }}
      accessibilityLiveRegion="polite"
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 28 }}>
        <Icon name="phone" size={40} color={k.text} />
        <Line broken={offline} />
        <Icon name="laptop" size={46} color={offline ? k.mute : k.text} />
      </View>
      <Txt display w="700" size={24} align="center" style={{ fontFamily: font.display }}>
        {offline ? `${name} is out of reach` : `Finding ${name}…`}
      </Txt>
      <Txt size={13.5} color={k.sub} align="center" style={{ marginTop: 8, lineHeight: 19 }}>
        {sub}
      </Txt>
      {why ? (
        <Txt size={12.5} color={k.mute} align="center" style={{ marginTop: 6 }} lines={2}>
          {why}
        </Txt>
      ) : null}
      {offline ? (
        <View style={{ alignSelf: "stretch", marginTop: 22 }}>
          <Btn label="Try now" kind="solid" onPress={() => session?.link.wake()} />
          {actions.map((a) => (
            <Btn key={a.label} label={a.label} onPress={a.onPress} />
          ))}
          <Btn
            label="Read what's kept on this phone"
            onPress={() => router.push({ pathname: "/history", params: { show: "log" } })}
          />
        </View>
      ) : null}
    </View>
  );
}
