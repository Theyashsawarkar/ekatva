/**
 * The connecting screen over the whole app (2026-12-14): while the phone
 * can't reach the laptop, every screen would be empty or stale, so instead of
 * Home alone showing it (with the tab bar still there, and the other tabs
 * half-working), one cover hides them all, tab bar included.
 *
 * It waits a moment before it shows, so a reconnect that takes a second
 * doesn't flash over what you're doing, and fades away once linked, leaving
 * you where you were. It steps aside for the screens it opens itself (what's
 * kept on this phone, pairing again). From it: Try now, the tunnel address
 * (for a laptop whose address changed while the phone was away), Pair again,
 * and the log kept on the phone.
 */
import { router, usePathname } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, BackHandler, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinkWait } from "./home/link-wait";
import { toast } from "./lac";
import { AddressSheet } from "./settings/address-sheet";
import { useApp, useLaptop, useLink } from "./state";
import { k } from "./theme";

/** Not linked this long before the cover shows. */
const GRACE_MS = 1200;
/** Screens the cover opens, shown over it. */
const ASIDE = new Set(["/history", "/pair"]);

export function ConnectingCover() {
  const { phase, session } = useApp();
  const link = useLink();
  const laptop = useLaptop();
  const path = usePathname();
  const down =
    phase === "ready" && !!laptop && link.status !== "online" && link.status !== "unpaired";
  const [up, setUp] = useState(false);
  const [editing, setEditing] = useState(false);
  const fade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!down) {
      Animated.timing(fade, { toValue: 0, duration: 220, useNativeDriver: true }).start(() =>
        setUp(false),
      );
      setEditing(false);
      return;
    }
    const t = setTimeout(() => {
      setUp(true);
      Animated.timing(fade, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    }, GRACE_MS);
    return () => clearTimeout(t);
  }, [down, fade]);

  const shown = up && !ASIDE.has(path);
  // Back leaves the app (the screens under the cover aren't there to go back through).
  useEffect(() => {
    if (!shown) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      BackHandler.exitApp();
      return true;
    });
    return () => sub.remove();
  }, [shown]);

  if (!shown || !session || !laptop) return null;
  const address = laptop.custom ?? laptop.url ?? null;
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { zIndex: 40, backgroundColor: k.ink, opacity: fade }]}
      accessibilityViewIsModal
    >
      <SafeAreaView style={{ flex: 1 }} edges={["top", "bottom"]}>
        <LinkWait
          actions={[
            {
              label: address ? "Change the tunnel address" : "Add the tunnel address",
              onPress: () => setEditing(true),
            },
            { label: "Pair again", onPress: () => router.push("/pair") },
          ]}
        />
      </SafeAreaView>
      {editing ? (
        <AddressSheet
          name={laptop.name}
          now={address?.replace("wss://", "") ?? ""}
          custom={!!laptop.custom}
          onSave={async (custom) => {
            await session.laptops.update(laptop.key, { custom });
            await session.journal.record({
              actor: { key: "local", name: "you" },
              action: "settings.tunnel",
              summary: custom
                ? `${laptop.name} is reached at ${custom} from anywhere`
                : `${laptop.name} is reached at the address it says`,
              input: { custom },
              ok: true,
            });
            session.link.wake();
            toast(custom ? `Using ${custom}` : "Using the laptop's own address");
            setEditing(false);
          }}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </Animated.View>
  );
}
