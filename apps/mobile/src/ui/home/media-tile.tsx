/**
 * What's playing on the laptop (2026-11-30, option A of
 * ~/Documents/mockups/ekatva-media-tile.html): the cover, the title and the
 * artist, a scrub bar the width of the tile, and 10 s back · play/pause · 10 s on.
 *
 * Two gestures:
 *  - drag the bar to seek. It grows under your finger, a handle and the time
 *    you'll land on appear over it, and a light tick marks every 10 seconds.
 *    The song keeps playing (nothing pauses and resumes, so nothing flips);
 *    the laptop is told once, when you let go.
 *  - swipe the tile: left for the next song, right for the previous one. The
 *    tile follows your finger with the song you're going to already beside
 *    it (nāda tells which, through MPD).
 *
 * No flicker: while you drag, and after you let go until the laptop reports
 * a position within 1.5 s of where you dropped it (or 2.5 s pass), the phone
 * keeps its own position and ignores older readings. Positions are timed from
 * when a reading reaches the phone, never by the laptop's clock (they may
 * differ by seconds). The bar and both times run on the UI thread from the
 * last reading to the end of the song: nothing re-renders while it plays.
 */
import type { Media, MediaAction } from "@ekatva/protocol";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Image, Pressable, StyleSheet, TextInput, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Reanimated, {
  cancelAnimation,
  Easing as REasing,
  runOnJS,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { Icon } from "../icon";
import { Txt } from "../lac";
import { useApp, useLink } from "../state";
import { font, k } from "../theme";
import { useArt } from "./art-cache";
import { useMotion } from "./motion";
import { Tile } from "./parts";

const COVER = 56;
const BAR = 30; // the bar's touch height
const TRACK = 3; // the track, at rest
const GROW = 7 / 3; // …and while held
const KNOB = 18;
const TICK_MS = 10_000;
/** After a seek: the phone's own position until the laptop's is this close… */
const NEAR_MS = 1500;
/** …or this long has passed. */
const HOLD_MS = 2500;
const AnimatedInput = Reanimated.createAnimatedComponent(TextInput);
const NO_COVER = ["#cdb38a", "#8a6a50", "#3a2e45", "#6b4a3a"] as const;

interface Song {
  title: string;
  artist: string;
  art: string | null;
}

/** "1:34", on the UI thread. A worklet of its own: written inside another, the compiler hoists it out as plain JS, and that crashes on the UI thread. */
function clockW(ms: number): string {
  "worklet";
  const t = Math.max(0, Math.round(Math.abs(ms) / 1000));
  const m = Math.floor(t / 60);
  const sec = t % 60;
  return `${m}:${sec < 10 ? "0" : ""}${sec}`;
}

export function MediaTile({
  media,
  onAction,
  onSeek,
}: {
  media: Media | null;
  onAction: (player: string, action: MediaAction) => void;
  /** Moves the track to `position` ms. */
  onSeek: (player: string, position: number) => void;
}) {
  const player = media?.players[0] ?? null;
  const { session } = useApp();
  const link = useLink();
  // The cover: fetched once per song by id, then kept.
  const art = useArt(player?.artId, link.status === "online" ? session?.link.client : null);
  const playing = player?.status === "Playing";
  const motion = useMotion();
  const len = player?.length ?? 0;
  const seekable = !!player && player.position !== null && len > 0;

  /* ---------- the position, on the UI thread ---------- */
  const pos = useSharedValue(0); // ms, running to the end while it plays
  const lenSV = useSharedValue(0);
  const target = useSharedValue(0); // where the finger is
  const held = useSharedValue(0); // 0 → 1 while the bar is held (animated)
  const dragging = useSharedValue(false);
  const tickSV = useSharedValue(0);
  const barW = useSharedValue(0);
  /** After a seek: where it was dropped, and until when the phone's position wins. */
  const hold = useRef<{ to: number; until: number } | null>(null);
  const scrubbing = useRef(false);

  const run = (from: number) => {
    cancelAnimation(pos);
    pos.set(Math.max(0, Math.min(len || from, from)));
    if (playing && motion && len > from)
      pos.set(withTiming(len, { duration: len - from, easing: REasing.linear }));
  };

  // Each reading from the laptop, timed from when it arrived here.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-synced on each new reading
  useEffect(() => {
    lenSV.set(len);
    if (scrubbing.current) return;
    if (!player || player.position === null || !len) {
      cancelAnimation(pos);
      pos.set(0);
      return;
    }
    const h = hold.current;
    if (h) {
      const near = Math.abs(player.position - h.to) < NEAR_MS;
      if (!near && Date.now() < h.until) {
        run(h.to + (playing ? Date.now() - (h.until - HOLD_MS) : 0));
        return;
      }
      hold.current = null;
    }
    run(player.position);
  }, [player?.id, player?.position, player?.at, len, playing, motion]);

  const onGrab = () => {
    scrubbing.current = true;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  };
  const onTick = (start: boolean) =>
    void (
      start ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium) : Haptics.selectionAsync()
    ).catch(() => undefined);
  const onDrop = (to: number) => {
    scrubbing.current = false;
    if (!player) return;
    const at = Math.round(to);
    hold.current = { to: at, until: Date.now() + HOLD_MS };
    run(at);
    onSeek(player.id, at);
  };
  /** The side buttons: 10 seconds back or on (the swipe changes the song). */
  const jump = (by: number) => {
    if (!seekable) return;
    void Haptics.selectionAsync().catch(() => undefined);
    onDrop(Math.max(0, Math.min(len - 1000, pos.get() + by)));
  };
  const onCancel = () => {
    scrubbing.current = false;
    const h = hold.current;
    run(h ? h.to : (player?.position ?? 0));
  };

  const scrub = usePanGesture({
    enabled: seekable,
    // Active at the first touch (a tap seeks too). No failOffsetY with it:
    // Gesture Handler refuses the pair (a render error in dev builds), and
    // with minDistance 0 it never took effect anyway.
    minDistance: 0,
    shouldCancelWhenOutside: false,
    onBegin: (e) => {
      "worklet";
      held.set(withTiming(1, { duration: 140 }));
      const w = barW.get();
      if (w > 0) target.set(Math.max(0, Math.min(1, e.x / w)) * lenSV.get());
    },
    onActivate: (e) => {
      "worklet";
      dragging.set(true);
      cancelAnimation(pos);
      const w = barW.get();
      if (w > 0) target.set(Math.max(0, Math.min(1, e.x / w)) * lenSV.get());
      pos.set(target.get());
      tickSV.set(Math.floor(target.get() / TICK_MS));
      runOnJS(onGrab)();
    },
    onUpdate: (e) => {
      "worklet";
      const w = barW.get();
      if (w <= 0) return;
      const t = Math.max(0, Math.min(1, e.x / w)) * lenSV.get();
      target.set(t);
      pos.set(t);
      const step = Math.floor(t / TICK_MS);
      if (step !== tickSV.get()) {
        tickSV.set(step);
        runOnJS(onTick)(step === 0);
      }
    },
    onFinalize: (e) => {
      "worklet";
      held.set(withTiming(0, { duration: 220 }));
      if (!dragging.get()) return;
      dragging.set(false);
      if (e.canceled) runOnJS(onCancel)();
      else runOnJS(onDrop)(target.get());
    },
  });

  /* ---------- the song shown, and its neighbours for the swipe ---------- */
  // After a swipe the new song shows at once, until the laptop says what's playing.
  const [shown, setShown] = useState<Song | null>(null);
  const title = player ? player.title || player.name : "";
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new song from the laptop replaces the guess
  useEffect(() => setShown(null), [title]);
  const current: Song = shown ?? {
    title: player ? title : "Nothing playing",
    artist: player ? player.artist || player.album || player.name : "Play something on the laptop",
    art: player ? art : null,
  };
  const prev: Song = {
    title: player?.prev?.title ?? "Previous song",
    artist: player?.prev?.artist ?? "",
    art: null,
  };
  const next: Song = {
    title: player?.next?.title ?? "Next song",
    artist: player?.next?.artist ?? "",
    art: null,
  };

  /* ---------- swipe: the strip of three (previous, this, next) ---------- */
  const [w, setW] = useState(0);
  const x = useState(() => new Animated.Value(0))[0];
  const drag = useState(() => new Animated.Value(0))[0]; // the finger's travel
  const settle = (to: number, after?: () => void) =>
    Animated.spring(drag, {
      toValue: to,
      useNativeDriver: true,
      damping: 24,
      stiffness: 220,
      mass: 0.9,
      overshootClamping: !!after,
      restDisplacementThreshold: 0.5,
      restSpeedThreshold: 2,
    }).start(({ finished }) => finished && after?.());
  const change = (toNext: boolean) => {
    if (!player || !w) return;
    const song = toNext ? next : prev;
    void Haptics.selectionAsync().catch(() => undefined);
    settle(toNext ? -w : w, () => {
      onAction(player.id, toNext ? "next" : "previous");
      setShown(song.title === "Next song" || song.title === "Previous song" ? null : song);
      drag.setValue(0);
    });
  };
  const swipe = usePanGesture({
    runOnJS: true,
    enabled: !!player && w > 0,
    activeOffsetX: [-12, 12],
    failOffsetY: [-14, 14],
    onUpdate: (e) => {
      // Past the end of the queue it stretches instead.
      const dx = e.translationX;
      const stuck = (dx < 0 && player?.next === null) || (dx > 0 && player?.prev === null);
      drag.setValue(stuck ? dx / 3 : dx);
    },
    onDeactivate: (e) => {
      const dx = e.translationX;
      const far = Math.abs(dx) > w * 0.2 || Math.abs(e.velocityX) > 700;
      const stuck = (dx < 0 && player?.next === null) || (dx > 0 && player?.prev === null);
      if (far && !stuck) change(dx < 0);
      else settle(0);
    },
  });
  useEffect(() => x.setValue(-w), [w, x]);

  const pane = (song: Song, live: boolean) => (
    <View style={[s.pane, { width: w || "100%" }]}>
      <View
        style={s.head}
        accessible={live}
        accessibilityRole={live ? "adjustable" : undefined}
        accessibilityLabel={live ? `${song.title}, ${song.artist}` : undefined}
        accessibilityHint={
          live ? "Swipe the tile left for the next song, right for the previous one" : undefined
        }
        accessibilityActions={
          live
            ? [
                { name: "increment", label: "Next song" },
                { name: "decrement", label: "Previous song" },
              ]
            : undefined
        }
        onAccessibilityAction={(e) => change(e.nativeEvent.actionName === "increment")}
      >
        <Cover art={song.art} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt w="600" size={14.5} lines={1}>
            {song.title}
          </Txt>
          <Txt size={12.5} color={k.sub} lines={1} style={{ marginTop: 1 }}>
            {song.artist}
          </Txt>
        </View>
      </View>

      <View style={{ marginTop: "auto" }}>
        {live ? (
          <Scrubber
            gesture={scrub}
            pos={pos}
            len={lenSV}
            held={held}
            barW={barW}
            enabled={seekable}
            onAdjust={(by) => {
              if (!player || player.position === null) return;
              onDrop(Math.max(0, Math.min(len, pos.get() + by)));
            }}
          />
        ) : (
          <View style={{ height: BAR + 14 }} />
        )}
        <View style={s.ctl}>
          <Round
            icon="rew"
            label="Back 10 seconds"
            onPress={() => jump(-10_000)}
            disabled={!live || !seekable}
          />
          <Pressable
            onPress={() => player && onAction(player.id, "play-pause")}
            disabled={!live || !player}
            accessibilityRole="button"
            accessibilityLabel={playing ? "Pause" : "Play"}
            hitSlop={6}
            style={({ pressed }) => [
              s.pp,
              { opacity: player ? 1 : 0.4, transform: [{ scale: pressed ? 0.92 : 1 }] },
            ]}
          >
            <Icon name={playing ? "pause" : "play"} size={17} color={k.ink} />
          </Pressable>
          <Round
            icon="fwd"
            label="Forward 10 seconds"
            onPress={() => jump(10_000)}
            disabled={!live || !seekable}
          />
        </View>
      </View>
    </View>
  );

  return (
    <GestureDetector gesture={swipe}>
      <Tile
        style={{ flex: 1 }}
        onLayout={(e) => setW(e.nativeEvent.layout.width - 2)}
        accessible={false}
      >
        <Animated.View
          style={{
            flexDirection: "row",
            width: w * 3 || "300%",
            height: "100%",
            transform: [{ translateX: Animated.add(x, drag) }],
          }}
        >
          {pane(prev, false)}
          {pane(current, true)}
          {pane(next, false)}
        </Animated.View>
      </Tile>
    </GestureDetector>
  );
}

/**
 * The scrub bar: a 3 pt track that grows to 7 under the finger, the played
 * part filled, a handle and the time over it while held, and the time played
 * and left underneath. All of it from shared values, on the UI thread.
 */
function Scrubber({
  gesture,
  pos,
  len,
  held,
  barW,
  enabled,
  onAdjust,
}: {
  gesture: ReturnType<typeof usePanGesture>;
  pos: SharedValue<number>;
  len: SharedValue<number>;
  held: SharedValue<number>;
  barW: SharedValue<number>;
  enabled: boolean;
  /** Accessibility: move by this many ms. */
  onAdjust: (by: number) => void;
}) {
  const frac = (): number => {
    "worklet";
    const l = len.get();
    return l > 0 ? Math.max(0, Math.min(1, pos.get() / l)) : 0;
  };
  const track = useAnimatedStyle(() => ({ transform: [{ scaleY: 1 + (GROW - 1) * held.get() }] }));
  const fill = useAnimatedStyle(() => ({
    transform: [{ translateX: -barW.get() * (1 - frac()) }],
  }));
  const knob = useAnimatedStyle(() => ({
    opacity: held.get(),
    transform: [{ translateX: frac() * barW.get() - KNOB / 2 }, { scale: 0.4 + 0.6 * held.get() }],
  }));
  const bubble = useAnimatedStyle(() => {
    const x = Math.max(22, Math.min(barW.get() - 22, frac() * barW.get()));
    return { opacity: held.get(), transform: [{ translateX: x - 24 }] };
  });
  const bubbleText = useAnimatedProps(() => {
    const text = clockW(pos.get());
    return { text, defaultValue: text } as never;
  });
  const played = useAnimatedProps(() => {
    const text = clockW(pos.get());
    return { text, defaultValue: text } as never;
  });
  const left = useAnimatedProps(() => {
    const text = `−${clockW(len.get() - pos.get())}`;
    return { text, defaultValue: text } as never;
  });
  const times = useAnimatedStyle(() => ({ opacity: 0.62 + 0.38 * held.get() }));

  return (
    <View>
      <GestureDetector gesture={gesture}>
        <View
          style={s.bar}
          onLayout={(e) => barW.set(e.nativeEvent.layout.width)}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Position in the song"
          accessibilityHint="Drag to seek. Adjust moves 10 seconds."
          accessibilityState={{ disabled: !enabled }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) =>
            onAdjust(e.nativeEvent.actionName === "increment" ? 10_000 : -10_000)
          }
        >
          <Reanimated.View style={[s.track, track]}>
            <Reanimated.View style={[s.fill, fill]} />
          </Reanimated.View>
          <Reanimated.View style={[s.knob, knob]} pointerEvents="none" />
          <Reanimated.View style={[s.bubble, bubble]} pointerEvents="none">
            <AnimatedInput
              editable={false}
              underlineColorAndroid="transparent"
              animatedProps={bubbleText}
              style={s.bubbleText}
            />
          </Reanimated.View>
        </View>
      </GestureDetector>
      <Reanimated.View style={[s.times, times]} pointerEvents="none">
        <AnimatedInput
          editable={false}
          underlineColorAndroid="transparent"
          animatedProps={played}
          style={s.time}
        />
        <AnimatedInput
          editable={false}
          underlineColorAndroid="transparent"
          animatedProps={left}
          style={[s.time, { textAlign: "right" }]}
        />
      </Reanimated.View>
    </View>
  );
}

function Round({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: "rew" | "fwd";
  label: string;
  onPress: () => void;
  disabled: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [
        s.round,
        { backgroundColor: pressed ? k.lift : "transparent", opacity: disabled ? 0.4 : 1 },
      ]}
    >
      <Icon name={icon} size={18} color={k.sub} />
    </Pressable>
  );
}

/**
 * The cover, fading in once it has loaded (never popping). Memoized with a
 * fixed source, so it never reloads or flickers unless the song changes.
 */
const Cover = memo(function Cover({ art }: { art: string | null }) {
  const source = useMemo(() => (art ? { uri: art } : null), [art]);
  const shown = useSharedValue(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new cover fades in again
  useEffect(() => {
    shown.set(0);
  }, [art]);
  const fade = useAnimatedStyle(() => ({ opacity: shown.get() }));
  return (
    <View style={s.cover}>
      <LinearGradient
        colors={[...NO_COVER]}
        locations={[0, 0.35, 0.7, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {source ? (
        <Reanimated.View style={[StyleSheet.absoluteFill, fade]}>
          <Image
            source={source}
            style={StyleSheet.absoluteFill}
            fadeDuration={0}
            resizeMethod="resize"
            onLoad={() => shown.set(withTiming(1, { duration: 220 }))}
          />
        </Reanimated.View>
      ) : null}
    </View>
  );
});

const s = StyleSheet.create({
  pane: { height: "100%", padding: 12, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  cover: {
    width: COVER,
    height: COVER,
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: k.edge,
  },
  bar: { height: BAR, justifyContent: "center" },
  track: {
    height: TRACK,
    borderRadius: TRACK / 2,
    backgroundColor: k.lift,
    overflow: "hidden",
  },
  fill: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: k.text,
    borderRadius: TRACK / 2,
  },
  knob: {
    position: "absolute",
    left: 0,
    top: (BAR - KNOB) / 2,
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    backgroundColor: k.text,
  },
  bubble: {
    position: "absolute",
    left: 0,
    top: -24,
    width: 48,
    height: 22,
    borderRadius: 11,
    backgroundColor: k.text,
    alignItems: "center",
    justifyContent: "center",
  },
  bubbleText: {
    color: k.ink,
    fontFamily: font.semi,
    fontSize: 12,
    padding: 0,
    textAlign: "center",
    width: 48,
    includeFontPadding: false,
  },
  times: { flexDirection: "row", justifyContent: "space-between", marginTop: -6, height: 14 },
  time: {
    color: k.sub,
    fontFamily: font.body,
    fontSize: 11,
    padding: 0,
    minWidth: 44,
    includeFontPadding: false,
    fontVariant: ["tabular-nums"],
  },
  ctl: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 2,
  },
  round: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  pp: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: k.text,
    alignItems: "center",
    justifyContent: "center",
  },
});
