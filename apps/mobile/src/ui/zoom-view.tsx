/**
 * A picture you can zoom (2026-11-30): pinch around your fingers, drag when
 * zoomed, double-tap to zoom in there (again to come back), one tap for the
 * caller: which third it was in (left, middle, right; always middle when
 * zoomed in), as a reader turns pages with the sides and shows its controls
 * with the middle. With `rotate`, two fingers turn it; it settles on the
 * nearest quarter turn, and turned sideways it fills the frame that way
 * (double-tap at its size turns it upright again). It springs back inside
 * its edges when you let go. All of it on the UI thread; helpers are top-level worklets (a
 * helper written inside a worklet is hoisted to plain JS and crashes the app,
 * 2026-11-30).
 */
import { useState } from "react";
import { Image, type LayoutChangeEvent, View } from "react-native";
import {
  GestureDetector,
  useExclusiveGestures,
  usePanGesture,
  usePinchGesture,
  useRotationGesture,
  useSimultaneousGestures,
  useTapGesture,
} from "react-native-gesture-handler";
import Reanimated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

const MAX = 6;
const SPRING = { damping: 22, stiffness: 220, mass: 0.8 };

function clampW(v: number, lo: number, hi: number): number {
  "worklet";
  return Math.min(hi, Math.max(lo, v));
}

const QUARTER = Math.PI / 2;

/** Which third of the frame a tap was in. */
function zoneW(x: number, w: number): "left" | "middle" | "right" {
  "worklet";
  if (w <= 0) return "middle";
  return x < w * 0.3 ? "left" : x > w * 0.7 ? "right" : "middle";
}

/** How far it may move at this zoom: half of what overflows the frame. */
function edgeW(fit: number, frame: number, scale: number): number {
  "worklet";
  return Math.max(0, (fit * scale - frame) / 2);
}

/** Its width on the screen at rest: turned sideways, its height (times the fit for that). */
function wideW(q: number, fw: number, fh: number, base: number): number {
  "worklet";
  return (q % 2 === 1 ? fh : fw) * base;
}

/** Its height on the screen at rest. */
function tallW(q: number, fw: number, fh: number, base: number): number {
  "worklet";
  return (q % 2 === 1 ? fw : fh) * base;
}

/** How much a picture turned sideways grows (or shrinks) to fill the frame that way. */
function sidewaysW(fw: number, fh: number, w: number, h: number): number {
  "worklet";
  if (fw <= 0 || fh <= 0) return 1;
  return Math.min(w / fh, h / fw);
}

export function ZoomView({
  uri,
  aspect,
  onTap,
  onZoom,
  rotate = false,
}: {
  uri: string;
  /** Two fingers turn it (a picture; not a page). */
  rotate?: boolean;
  /** Width over height of the picture. */
  aspect: number;
  onTap?: (where: "left" | "middle" | "right") => void;
  /** Zoomed in or back at its size. */
  onZoom?: (zoomed: boolean) => void;
}) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const W = useSharedValue(0);
  const H = useSharedValue(0);
  const FW = useSharedValue(0);
  const FH = useSharedValue(0);
  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const s0 = useSharedValue(1);
  const x0 = useSharedValue(0);
  const y0 = useSharedValue(0);
  const zoomedJS = useSharedValue(false);
  /** Turned: now (radians), at the start of a twist, and the quarter it rests on (0–3). */
  const rot = useSharedValue(0);
  const r0 = useSharedValue(0);
  const q = useSharedValue(0);
  /** Its fit for the way it's turned (1 upright). */
  const base = useSharedValue(1);

  const layout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    const fw = Math.min(width, height * aspect);
    setBox({ w: fw, h: fw / aspect });
    W.set(width);
    H.set(height);
    FW.set(fw);
    FH.set(fw / aspect);
  };

  const tell = (z: boolean) => onZoom?.(z);
  const tap = (where: "left" | "middle" | "right") => onTap?.(where);

  const pinch = usePinchGesture({
    onBegin: () => {
      "worklet";
      s0.set(scale.get());
      x0.set(tx.get());
      y0.set(ty.get());
    },
    onUpdate: (e) => {
      "worklet";
      const was = s0.get();
      // A little past the limits while pinching; it springs back on release.
      const s = clampW(was * e.scale, 0.85, MAX * 1.15);
      // The point under your fingers stays under them.
      const fx = e.focalX - W.get() / 2;
      const fy = e.focalY - H.get() / 2;
      tx.set(fx - ((fx - x0.get()) * s) / was);
      ty.set(fy - ((fy - y0.get()) * s) / was);
      scale.set(s);
    },
    onDeactivate: () => {
      "worklet";
      const s = clampW(scale.get(), 1, MAX);
      const mx = edgeW(wideW(q.get(), FW.get(), FH.get(), base.get()), W.get(), s);
      const my = edgeW(tallW(q.get(), FW.get(), FH.get(), base.get()), H.get(), s);
      scale.set(withSpring(s, SPRING));
      tx.set(withSpring(clampW(tx.get(), -mx, mx), SPRING));
      ty.set(withSpring(clampW(ty.get(), -my, my), SPRING));
      const z = s > 1.01;
      if (z !== zoomedJS.get()) {
        zoomedJS.set(z);
        runOnJS(tell)(z);
      }
    },
  });

  const pan = usePanGesture({
    minPointers: 1,
    maxPointers: 2,
    onBegin: () => {
      "worklet";
      x0.set(tx.get());
      y0.set(ty.get());
    },
    onUpdate: (e) => {
      "worklet";
      if (scale.get() <= 1.01) return;
      const mx = edgeW(wideW(q.get(), FW.get(), FH.get(), base.get()), W.get(), scale.get());
      const my = edgeW(tallW(q.get(), FW.get(), FH.get(), base.get()), H.get(), scale.get());
      // Past an edge it stretches a third as far.
      const nx = x0.get() + e.translationX;
      const ny = y0.get() + e.translationY;
      tx.set(Math.abs(nx) > mx ? Math.sign(nx) * (mx + (Math.abs(nx) - mx) / 3) : nx);
      ty.set(Math.abs(ny) > my ? Math.sign(ny) * (my + (Math.abs(ny) - my) / 3) : ny);
    },
    onDeactivate: (e) => {
      "worklet";
      const mx = edgeW(wideW(q.get(), FW.get(), FH.get(), base.get()), W.get(), scale.get());
      const my = edgeW(tallW(q.get(), FW.get(), FH.get(), base.get()), H.get(), scale.get());
      // A flick carries on a little, then stops at the edge.
      tx.set(withSpring(clampW(tx.get() + e.velocityX * 0.08, -mx, mx), SPRING));
      ty.set(withSpring(clampW(ty.get() + e.velocityY * 0.08, -my, my), SPRING));
    },
  });

  const double = useTapGesture({
    numberOfTaps: 2,
    onActivate: (e) => {
      "worklet";
      if (scale.get() > 1.01) {
        scale.set(withTiming(1, { duration: 260 }));
        tx.set(withTiming(0, { duration: 260 }));
        ty.set(withTiming(0, { duration: 260 }));
        zoomedJS.set(false);
        runOnJS(tell)(false);
        return;
      }
      // Turned and at its size: upright again (the nearest whole turn).
      if (q.get() !== 0) {
        const whole = Math.round(rot.get() / (Math.PI * 2)) * Math.PI * 2;
        rot.set(withTiming(whole, { duration: 280 }));
        q.set(0);
        base.set(withTiming(1, { duration: 280 }));
        tx.set(withTiming(0, { duration: 280 }));
        ty.set(withTiming(0, { duration: 280 }));
        return;
      }
      const s = 2.5;
      const fx = e.x - W.get() / 2;
      const fy = e.y - H.get() / 2;
      const mx = edgeW(FW.get(), W.get(), s);
      const my = edgeW(FH.get(), H.get(), s);
      scale.set(withTiming(s, { duration: 260 }));
      tx.set(withTiming(clampW(-fx * (s - 1), -mx, mx), { duration: 260 }));
      ty.set(withTiming(clampW(-fy * (s - 1), -my, my), { duration: 260 }));
      zoomedJS.set(true);
      runOnJS(tell)(true);
    },
  });

  const single = useTapGesture({
    numberOfTaps: 1,
    onActivate: (e) => {
      "worklet";
      runOnJS(tap)(scale.get() > 1.01 ? "middle" : zoneW(e.x, W.get()));
    },
  });

  const twist = useRotationGesture({
    enabled: rotate,
    onBegin: () => {
      "worklet";
      r0.set(rot.get());
    },
    onUpdate: (e) => {
      "worklet";
      rot.set(r0.get() + e.rotation);
    },
    onDeactivate: () => {
      "worklet";
      // Settle on the nearest quarter turn; sideways, fill the frame that way.
      const n = Math.round(rot.get() / QUARTER);
      const quarter = ((n % 4) + 4) % 4;
      q.set(quarter);
      rot.set(withSpring(n * QUARTER, SPRING));
      base.set(
        withSpring(quarter % 2 === 1 ? sidewaysW(FW.get(), FH.get(), W.get(), H.get()) : 1, SPRING),
      );
      tx.set(withSpring(0, SPRING));
      ty.set(withSpring(0, SPRING));
    },
  });

  const gesture = useSimultaneousGestures(pinch, twist, pan, useExclusiveGestures(double, single));

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.get() },
      { translateY: ty.get() },
      { rotate: `${rot.get()}rad` },
      { scale: scale.get() * base.get() },
    ],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <View
        onLayout={layout}
        style={{ flex: 1, alignItems: "center", justifyContent: "center", overflow: "hidden" }}
        accessible
        accessibilityRole="image"
        accessibilityHint={
          rotate
            ? "Pinch or double-tap to zoom, turn with two fingers"
            : "Pinch or double-tap to zoom"
        }
      >
        {box.w ? (
          <Reanimated.View style={[{ width: box.w, height: box.h }, style]}>
            {/* Decoded whole, so it stays sharp zoomed in. */}
            <Image
              source={{ uri }}
              style={{ width: box.w, height: box.h }}
              resizeMode="contain"
              resizeMethod="scale"
            />
          </Reanimated.View>
        ) : null}
      </View>
    </GestureDetector>
  );
}
