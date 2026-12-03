/**
 * Under the tools on Home (2026-12-01, design E in
 * ~/Documents/mockups/ekatva-home-tools.html): Restart as a pill, and
 * "Slide to power off", a knob you drag to the end, so a stray tap never
 * starts it. Both then ask for your fingerprint (askPower).
 */
import * as Haptics from "expo-haptics";
import { useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { Icon, type IconName } from "../icon";
import { Txt } from "../lac";
import { k } from "../theme";

const H = 64; // the same as the tool squares above it (parts.tsx h.square)
const KNOB = 52;
const PAD = (H - KNOB) / 2 - 1;
/** How far along the track counts as "slid all the way". */
const DONE = 0.85;

export function PowerRow({
  onRestart,
  onPowerOff,
  disabled,
}: {
  onRestart: () => void;
  onPowerOff: () => void;
  disabled?: boolean;
}) {
  return (
    <View style={{ flexDirection: "row", gap: 12, marginTop: 12, opacity: disabled ? 0.4 : 1 }}>
      <Pressable
        onPress={onRestart}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel="Restart the laptop"
        style={({ pressed }) => [s.chip, pressed ? { backgroundColor: k.plum } : null]}
      >
        <Icon name="refresh" size={20} color={k.brass2} />
        <Txt w="600" size={14}>
          Restart
        </Txt>
      </Pressable>
      <Slide label="Slide to power off" icon="power" onDone={onPowerOff} disabled={disabled} />
    </View>
  );
}

/**
 * A red knob you drag to the end, for what a stray tap must never start
 * (power off, forgetting the laptop). Then onDone (which asks for the
 * fingerprint); let go early and it springs back. `tone="calm"`: the same
 * guard for what isn't dangerous, only deliberate (logging in from a pocket).
 */
export function Slide({
  label,
  icon,
  onDone,
  disabled,
  style,
  tone = "danger",
}: {
  label: string;
  icon: IconName;
  onDone: () => void;
  disabled?: boolean;
  style?: ViewStyle;
  tone?: "danger" | "calm";
}) {
  const calm = tone === "calm";
  const [w, setW] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const max = Math.max(0, w - KNOB - PAD * 2);
  const back = () =>
    Animated.spring(x, { toValue: 0, useNativeDriver: true, damping: 18, stiffness: 200 }).start();

  const pan = usePanGesture({
    runOnJS: true,
    enabled: !disabled && max > 0,
    activeOffsetX: [-6, 6],
    failOffsetY: [-14, 14],
    onUpdate: (e) => x.setValue(Math.max(0, Math.min(max, e.translationX))),
    onDeactivate: (e) => {
      if (e.translationX >= max * DONE) {
        void Haptics.notificationAsync(
          calm
            ? Haptics.NotificationFeedbackType.Success
            : Haptics.NotificationFeedbackType.Warning,
        ).catch(() => undefined);
        Animated.timing(x, { toValue: max, duration: 90, useNativeDriver: true }).start(() => {
          onDone();
          back();
        });
      } else back();
    },
  });

  const fade = max
    ? x.interpolate({ inputRange: [0, max * 0.6], outputRange: [1, 0], extrapolate: "clamp" })
    : 1;

  return (
    <GestureDetector gesture={pan}>
      <View
        style={[s.track, calm ? { borderColor: k.line2, backgroundColor: k.plum } : null, style]}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint="Slide the knob to the end, or double-tap"
        accessibilityActions={[{ name: "activate" }]}
        onAccessibilityAction={() => !disabled && onDone()}
      >
        <Animated.View style={[StyleSheet.absoluteFill, s.center, { opacity: fade }]}>
          <Txt w="600" size={14} color={calm ? k.sub : k.rose} style={{ marginLeft: KNOB - 8 }}>
            {label}
          </Txt>
        </Animated.View>
        <Animated.View
          style={[
            s.knob,
            calm ? { backgroundColor: k.text } : null,
            { transform: [{ translateX: x }] },
          ]}
        >
          <Icon name={icon} size={24} color={calm ? k.ink : k.onRose} />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const s = StyleSheet.create({
  chip: {
    height: H,
    paddingHorizontal: 18,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: k.line2,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  track: {
    flex: 1,
    height: H,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: `${k.rose}73`,
    justifyContent: "center",
    overflow: "hidden",
  },
  center: { alignItems: "center", justifyContent: "center" },
  knob: {
    position: "absolute",
    left: PAD,
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    backgroundColor: k.rose,
    alignItems: "center",
    justifyContent: "center",
  },
});
