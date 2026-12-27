/**
 * An app's logo (2026-12-01): its own launcher icon, read from Android for
 * apps on this phone (by package), or given as a PNG (laptop apps, from the
 * laptop). Until it's there, or when there's none, the app's first letter on
 * a rounded square. A build from the laptop's shelf brings its own icon
 * (`fallback`), shown until the app is on the phone. Icons are kept once
 * read, so scrolling doesn't ask again; a miss isn't kept, and coming back to ekatva reads them again (an app
 * installed or updated meanwhile shows its new icon).
 */
import { useEffect, useState } from "react";
import { AppState, Image, PixelRatio, View } from "react-native";
import { phone } from "../../modules/ekatva-phone";
import { Txt } from "./lac";
import { k } from "./theme";

const read = new Map<string, Promise<string | null>>();
AppState.addEventListener("change", (s) => {
  if (s === "active") read.clear();
});

/** An installed app's icon as a data URL, or null (not installed, or no native module). */
export function useAppIcon(pkg: string | null | undefined, size: number): string | null {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    // An older build has no appIcon (it's native): letters until it's updated.
    if (!pkg || typeof phone?.appIcon !== "function") return;
    const native = phone;
    const px = Math.round(PixelRatio.getPixelSizeForLayoutSize(size));
    const key = `${pkg}@${px}`;
    let p = read.get(key);
    if (!p) {
      const asked = native.appIcon(pkg, px).catch(() => null);
      p = asked;
      read.set(key, asked);
      // A miss (not installed yet) isn't kept.
      void asked.then((b64) => {
        if (!b64 && read.get(key) === asked) read.delete(key);
      });
    }
    let live = true;
    void p.then((b64) => live && setUri(b64 ? `data:image/png;base64,${b64}` : null));
    return () => {
      live = false;
    };
  }, [pkg, size]);
  return uri;
}

export function AppLogo({
  name,
  pkg,
  png,
  fallback,
  size = 44,
  tint = k.brass2,
}: {
  name: string;
  /** A package on this phone: its icon comes from Android. */
  pkg?: string | null;
  /** Or the icon itself (base64 PNG), e.g. a laptop app's. */
  png?: string | null;
  /** The icon read from the build on the laptop (a data URL): shown while the phone has none of its own. */
  fallback?: string | null;
  size?: number;
  tint?: string;
}) {
  const fromPhone = useAppIcon(png ? null : pkg, size);
  const uri = png ? `data:image/png;base64,${png}` : (fromPhone ?? fallback ?? null);
  const radius = Math.round(size * 0.3);
  if (uri)
    return (
      <Image
        source={{ uri }}
        style={{ width: size, height: size, borderRadius: radius }}
        accessibilityIgnoresInvertColors
      />
    );
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        backgroundColor: k.plum2,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Txt display w="700" size={Math.round(size * 0.4)} color={tint}>
        {name.slice(0, 1).toUpperCase()}
      </Txt>
    </View>
  );
}
