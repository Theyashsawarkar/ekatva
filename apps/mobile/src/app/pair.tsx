import { parseOffer, toB64u } from "@ekatva/link";
import type { Capability } from "@ekatva/protocol";
import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { phone } from "../../modules/ekatva-phone";
import { PHONE_ALL, PHONE_DEFAULT } from "../core/laptops";
import { errorText } from "../ui/errors";
import { Icon } from "../ui/icon";
import { Btn, Glyph, Navbar, Page, Panel, Sheet, Toggle, Txt, toast } from "../ui/lac";
import { useApp } from "../ui/state";
import { k } from "../ui/theme";

type Phase = "scan" | "connecting";

/**
 * Scan the laptop's QR code; compare the emoji; confirm on the laptop. The
 * scanner is Google's (Play services): no camera permission, no model in the
 * app. Pasting the `ekatva://pair` link works too. Something going wrong is a
 * short note that fades (a toast): the screen stays as it was, its Scan and
 * Paste buttons right there to try again.
 */
export default function Pair() {
  const { session, confirm } = useApp();
  /** The laptop said yes: the phone's own yes, with what it may do. */
  const [ask, setAsk] = useState<{
    name: string;
    fingerprint: string;
    answer: (g: Capability[] | null) => void;
  } | null>(null);
  const [allowAll, setAllowAll] = useState(false);
  /** Leaving the screen with the question open is a no (the pairing doesn't hang). */
  const pendingAnswer = useRef<((g: Capability[] | null) => void) | null>(null);
  useEffect(() => () => pendingAnswer.current?.(null), []);
  const [phase, setPhase] = useState<Phase>("scan");
  const [emoji, setEmoji] = useState<string[] | null>(null);
  const [done, setDone] = useState<string | null>(null);
  /** The code was a paired laptop's: connecting, not pairing. */
  const [known, setKnown] = useState<string | null>(null);
  const busy = useRef(false);
  /** How it works, behind the ⓘ (the screen itself stays bare). */
  const [info, setInfo] = useState(false);
  /** The last failure in full: the toast says it in a few words, the ⓘ in full. */
  const [lastError, setLastError] = useState<string | null>(null);
  /** Says what went wrong in a few words, for a moment, and puts the screen back as it was. */
  const fail = (message: string, laptop: string | null = null, full: string | null = null) => {
    toast(laptop ? `Couldn't reach ${laptop}: ${message}` : message);
    setLastError(full);
    setEmoji(null);
    setPhase("scan");
    busy.current = false;
  };

  const scanned = async (data: string, from: "scan" | "paste") => {
    if (busy.current || !session) return;
    if (!data) {
      fail(from === "paste" ? "Nothing to paste" : "Nothing scanned");
      return;
    }
    if (!data.startsWith("ekatva://pair")) {
      fail(from === "paste" ? "Invalid link" : "Not an ekatva code");
      return;
    }
    busy.current = true;
    setPhase("connecting");
    let was: string | null = null;
    try {
      was = session.laptops.get(toB64u(parseOffer(data).key))?.name ?? null;
    } catch {
      // damaged: pair() says so
    }
    setKnown(was);
    try {
      const laptop = await session.link.pair(
        data,
        setEmoji,
        (l) =>
          new Promise<Capability[] | null>((resolve) => {
            const answer = (g: Capability[] | null) => {
              pendingAnswer.current = null;
              resolve(g);
            };
            pendingAnswer.current = answer;
            setAllowAll(false);
            setAsk({ ...l, answer });
          }),
      );
      setDone(laptop.name);
      setTimeout(() => router.back(), 1200);
    } catch (e) {
      // Not again by itself: rescanning the same code would just fail again.
      fail(brief(errorText(e)), was, errorText(e));
    }
  };

  const scan = async () => {
    setPhase("scan");
    busy.current = false;
    if (!phone) {
      fail("Can't scan here: paste the link");
      return;
    }
    try {
      await scanned(await phone.scanQr(), "scan");
    } catch (e) {
      // Closing the scanner isn't an error: just stay here.
      if (!/cancel/i.test(errorText(e))) fail("Scan failed");
    }
  };
  const paste = async () => {
    busy.current = false;
    await scanned((await Clipboard.getStringAsync()).trim(), "paste");
  };
  // Straight to the scanner when this opens.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, on open
  useEffect(() => {
    void scan();
  }, []);

  return (
    <Page scroll={false} bottom={24}>
      <Navbar
        back="Close"
        mid="Pair with a laptop"
        right={
          <Pressable
            onPress={() => setInfo(true)}
            accessibilityRole="button"
            accessibilityLabel="How pairing works"
            hitSlop={10}
            style={({ pressed }) => [s.info, pressed ? { backgroundColor: k.lift } : null]}
          >
            <Icon name="info" size={19} color={k.brass2} />
          </Pressable>
        }
      />
      {ask ? (
        <View style={{ flex: 1, justifyContent: "center" }}>
          <Panel
            style={{
              paddingVertical: 24,
              paddingHorizontal: 18,
              gap: 12,
              borderColor: `${k.amber}73`,
            }}
          >
            {emoji ? (
              <Txt size={30} align="center" style={{ letterSpacing: 8 }}>
                {emoji.join(" ")}
              </Txt>
            ) : null}
            <Txt display w="600" size={19} align="center">
              Pair with {ask.name}?
            </Txt>
            <Txt mono size={12.5} color={k.sub} align="center">
              key {ask.fingerprint}
            </Txt>
            <Txt size={13.5} color={k.sub} style={{ lineHeight: 20 }}>
              Only if you started this on your own laptop, and it showed the same four emoji. It may
              see this phone's battery and network, lock it, switch light and dark, send it files
              and links, and read its action log.
            </Txt>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Txt w="600" size={14.5}>
                  Also messages, calls and files
                </Txt>
                <Txt size={12.5} color={k.mute} style={{ lineHeight: 17 }}>
                  And notifications, the clipboard, installing apps, apps' logs. Off: switch on
                  later in Settings → Permissions.
                </Txt>
              </View>
              <Toggle on={allowAll} onChange={setAllowAll} label="Also messages, calls and files" />
            </View>
            <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
              <Btn
                label="Don't pair"
                onPress={() => {
                  ask.answer(null);
                  setAsk(null);
                }}
                style={{ flex: 1 }}
              />
              <Btn
                label="Pair"
                kind="solid"
                onPress={() =>
                  void confirm(`Pair with ${ask.name}`).then((ok) => {
                    if (!ok) return;
                    ask.answer(allowAll ? [...PHONE_ALL] : [...PHONE_DEFAULT]);
                    setAsk(null);
                  })
                }
                style={{ flex: 1 }}
              />
            </View>
          </Panel>
        </View>
      ) : done && !emoji ? (
        <View style={{ flex: 1, justifyContent: "center" }}>
          <Panel
            style={{
              alignItems: "center",
              paddingVertical: 28,
              paddingHorizontal: 18,
              gap: 12,
              borderColor: `${k.sage}73`,
            }}
          >
            <Glyph name="check" color={k.sage} size={56} radius={18} />
            <Txt display w="600" size={19} align="center">
              Connected to {done}
            </Txt>
            <Txt size={14} color={k.sub} align="center" style={{ lineHeight: 20 }}>
              It knows the way now: on any network, the phone comes back by itself.
            </Txt>
          </Panel>
        </View>
      ) : emoji ? (
        <View style={{ flex: 1, justifyContent: "center" }}>
          <Panel
            style={{
              alignItems: "center",
              paddingVertical: 28,
              paddingHorizontal: 18,
              gap: 12,
              borderColor: `${k.brass}73`,
            }}
          >
            <Txt size={44} style={{ letterSpacing: 10 }}>
              {emoji.join(" ")}
            </Txt>
            <Txt display w="600" size={19} align="center">
              {done ? `Paired with ${done}` : "Does your laptop show the same four?"}
            </Txt>
            {done ? null : (
              <Txt size={14} color={k.sub} align="center" style={{ lineHeight: 20 }}>
                If they match, confirm on the laptop, then here. If they don't, refuse there:
                someone else may have used the code.
              </Txt>
            )}
          </Panel>
        </View>
      ) : (
        <View style={{ flex: 1, justifyContent: "center" }}>
          <Panel style={{ padding: 20, alignItems: "center", gap: 12 }}>
            {phase === "connecting" ? (
              <>
                <ActivityIndicator color={k.brass} size="large" />
                <Txt w="600">{known ? `Connecting to ${known}…` : "Connecting to the laptop…"}</Txt>
                <Txt size={13} color={k.sub} align="center">
                  Through its tunnel or on this Wi-Fi, whichever answers
                </Txt>
              </>
            ) : (
              <>
                <Glyph name="qr" color={k.brass2} size={48} radius={14} />
                <Txt display w="600" size={19} align="center">
                  Scan the laptop's code
                </Txt>
                <Btn
                  label="Scan the code"
                  icon="qr"
                  kind="solid"
                  onPress={() => void scan()}
                  style={{ alignSelf: "stretch" }}
                />
                <Btn
                  label="Paste the link"
                  icon="clip"
                  onPress={() => void paste()}
                  style={{ alignSelf: "stretch", marginTop: 0 }}
                />
              </>
            )}
          </Panel>
        </View>
      )}
      {info ? (
        <View style={[StyleSheet.absoluteFill, { zIndex: 40 }]}>
          <Sheet title="Pairing a laptop" onClose={() => setInfo(false)}>
            <View style={{ gap: 14 }}>
              {lastError ? (
                <Panel style={{ padding: 14, borderColor: `${k.rose}73`, gap: 4 }}>
                  <Txt size={12.5} w="600" color={k.rose}>
                    What went wrong last time
                  </Txt>
                  <Txt size={13.5} style={{ lineHeight: 19 }}>
                    {lastError}
                  </Txt>
                </Panel>
              ) : null}
              <Step n={1}>
                On the laptop, open ekatva's window (Super+Ctrl+O) or run{" "}
                <Txt mono size={13.5}>
                  ekatva pair
                </Txt>
                .
              </Step>
              <Step n={2}>Scan its QR code here, or copy its link and tap Paste the link.</Step>
              <Step n={3}>
                A new laptop shows four emoji: if this phone shows the same four, confirm on the
                laptop.
              </Step>
              <Txt size={13} color={k.sub} style={{ lineHeight: 19 }}>
                It works from any network. A laptop already paired just connects, no emoji. The code
                works for two minutes, and nothing in it is a lasting secret: the connection is
                end-to-end encrypted with this phone's own key.
              </Txt>
            </View>
          </Sheet>
        </View>
      ) : null}
    </Page>
  );
}

/** "Pairing failed: the laptop said no (code 4)…" → a few words for the toast. */
function brief(message: string): string {
  if (/expir|too old|timed? ?out|timeout/i.test(message)) return "Code expired: scan a new one";
  if (/refus|declin|denied|rejected/i.test(message)) return "Refused on the laptop";
  const first = message.split(/[.:\n]/)[0]?.trim() ?? "";
  return first.length > 42 ? `${first.slice(0, 40).trimEnd()}…` : first || "Couldn't pair";
}

/** One step of how pairing works: its number in a ring, then what to do. */
function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
      <View style={s.num}>
        <Txt w="700" size={13} color={k.brass2}>
          {n}
        </Txt>
      </View>
      <Txt size={14.5} style={{ flex: 1, lineHeight: 21 }}>
        {children}
      </Txt>
    </View>
  );
}

const s = StyleSheet.create({
  info: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  num: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: k.line2,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -1,
  },
});
