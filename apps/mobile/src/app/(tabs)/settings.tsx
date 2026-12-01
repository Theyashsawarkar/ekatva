/**
 * Settings (2026-12-01, the user's pick: ~/Documents/mockups/ekatva-settings-top.html
 * T4 over the tiles of S1c). On top, the laptop you're paired with as a glass
 * card: its name, whether it's connected, and what you'd check (how, from
 * anywhere, paired, its key). Under it four tiles: the tunnel address (the
 * one thing about the connection you can change: a tap edits it right there),
 * then what the laptop may do here, this phone's permissions and history,
 * each opening its own page. Then Lock now and Pair another, and forgetting the
 * laptop as a slider (like Power off on Home: a stray tap can't do it; your
 * fingerprint follows). Apps have their own tab.
 */
import Constants from "expo-constants";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Slide } from "../../ui/home/power-row";
import { Icon, type IconName } from "../../ui/icon";
import { Glyph, Page, Txt, toast } from "../../ui/lac";
import { available, usePermissions } from "../../ui/permissions";
import { AddressSheet } from "../../ui/settings/address-sheet";
import { awayOf } from "../../ui/settings/away";
import { PHONE_CAPS } from "../../ui/settings/caps";
import { useRootsToday } from "../../ui/settings/roots";
import { useApp, useLaptop, useLink } from "../../ui/state";
import { k } from "../../ui/theme";

const TONE = { sage: k.sage, amber: k.amber, rose: k.rose } as const;

export default function Settings() {
  const app = useApp();
  const { session } = app;
  const link = useLink();
  const laptop = useLaptop();
  const { perms } = usePermissions();
  const today = useRootsToday();
  /** The laptop's key, shown only when you ask (the eye). */
  const [showKey, setShowKey] = useState(false);

  const via = link.status === "online" ? link.via : null;
  const away = awayOf(laptop);
  const status = via
    ? { text: "Connected", color: k.sage }
    : link.status === "connecting"
      ? { text: "Connecting…", color: k.amber }
      : { text: "Not connected", color: k.mute };
  const how =
    via === "lan"
      ? "Same Wi-Fi, encrypted"
      : via === "tunnel"
        ? "Through the tunnel, encrypted"
        : link.status === "connecting"
          ? "Looking for it"
          : "Not now";
  /** Where it's reached from away: set on this phone, or what the laptop says. */
  const address = laptop?.custom ?? laptop?.url ?? null;
  const [editing, setEditing] = useState(false);
  const granted = laptop ? PHONE_CAPS.filter((c) => laptop.grants.includes(c)).length : 0;
  const needed = perms?.filter((p) => p.essential && !p.on).length ?? 0;
  const allowed = perms?.filter((p) => p.on).length ?? 0;

  const forget = () => {
    if (!laptop) return;
    void app.confirm(`Forget ${laptop.name}?`).then(async (ok) => {
      if (!ok) return;
      await session?.link.forget(laptop.key);
      toast(`This phone forgot ${laptop.name}: pair again to reconnect`);
    });
  };

  return (
    <Page title="Settings">
      {laptop ? (
        <View style={s.card}>
          <LinearGradient
            colors={[`${k.steel}2e`, `${k.steel}00`]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0.9, y: 0.8 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Glyph name="laptop" color={k.steel} size={46} radius={15} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt display w="700" size={22} lines={1}>
                {laptop.name}
              </Txt>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 }}>
                <View style={[s.dot, { backgroundColor: status.color }]} />
                <Txt size={13} color={status.color}>
                  {status.text}
                </Txt>
              </View>
            </View>
          </View>
          <View style={s.facts}>
            <Fact
              label="How"
              value={via === "lan" ? "Same Wi-Fi" : via === "tunnel" ? "Tunnel" : how}
            />
            <Fact label="From anywhere" value={away.label} color={TONE[away.tone]} />
            <Fact
              label="Paired"
              value={new Date(laptop.pairedAt).toLocaleDateString([], {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            />
            <Fact label="Encrypted" value="End to end" color={k.sage} />
          </View>
          <View style={s.keyRow}>
            <Icon name="key" size={16} color={k.mute} />
            <Txt size={12} color={k.mute}>
              Key
            </Txt>
            <Txt
              mono
              size={12.5}
              color={showKey ? k.text : k.mute}
              lines={1}
              style={{ flex: 1, letterSpacing: showKey ? 0 : 1.5 }}
              label={showKey ? "The laptop's key, as paired" : "The laptop's key, hidden"}
            >
              {showKey
                ? (laptop.key.slice(0, 16).match(/.{4}/g) ?? []).join(" ")
                : "•••• •••• •••• ••••"}
            </Txt>
            <Pressable
              onPress={() => setShowKey((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel={showKey ? "Hide the key" : "Show the key"}
              hitSlop={10}
              style={({ pressed }) => [s.eye, pressed ? { backgroundColor: k.lift } : null]}
            >
              <Icon name={showKey ? "eyeOff" : "eye"} size={17} color={k.sub} />
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable
          onPress={() => router.push("/pair")}
          accessibilityRole="button"
          style={({ pressed }) => [s.card, pressed ? { backgroundColor: k.lift } : null]}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Glyph name="qr" color={k.brass2} size={46} radius={15} />
            <View style={{ flex: 1 }}>
              <Txt display w="700" size={20}>
                No laptop yet
              </Txt>
              <Txt size={13} color={k.sub}>
                Pair one to start
              </Txt>
            </View>
            <Icon name="chev" size={16} color={k.mute} />
          </View>
        </Pressable>
      )}

      <View style={s.grid}>
        <Tile
          icon="globe"
          color={TONE[away.tone]}
          title="Tunnel address"
          value={address ? address.replace(/^wss:\/\//, "") : "Add one"}
          mono={!!address}
          valueColor={address ? undefined : k.amber}
          sub={
            !address
              ? "for reaching it from away"
              : laptop?.custom
                ? `set on this phone · ${away.label.toLowerCase()}`
                : `${laptop?.name}'s own · ${away.label.toLowerCase()}`
          }
          icon2="pencil"
          disabled={!laptop}
          onPress={() => setEditing(true)}
        />
        <Tile
          icon="shield"
          color={k.brass2}
          title={`${laptop?.name ?? "Laptop"} may do`}
          value={laptop ? `${granted} of ${PHONE_CAPS.length}` : "—"}
          sub="on this phone"
          disabled={!laptop}
          onPress={() => router.push("/grants")}
        />
        <Tile
          icon="key"
          color={needed ? k.amber : k.sage}
          title="Permissions"
          value={!available() || !perms ? "Android only" : needed ? `${needed} missing` : "All set"}
          valueColor={needed ? k.amber : undefined}
          sub={perms ? `${allowed} of ${perms.length} allowed` : "this phone"}
          onPress={() => router.push("/permissions")}
        />
        <Tile
          icon="list"
          color={k.brass2}
          title="History"
          value={today === null ? "Log" : `${today} today`}
          sub="root requests, actions"
          onPress={() => router.push("/history")}
        />
      </View>

      <View style={{ flexDirection: "row", gap: 12, marginTop: 12 }}>
        <Pill2 icon="lock" label="Lock now" onPress={() => app.lock()} />
        <Pill2
          icon="qr"
          label={laptop ? "Pair another" : "Pair"}
          onPress={() => router.push("/pair")}
        />
      </View>
      {laptop ? (
        <Slide
          label={`Slide to forget ${laptop.name}`}
          icon="unlink"
          onDone={forget}
          style={{ flex: 0, marginTop: 12 }}
        />
      ) : null}
      <Txt size={12.5} color={k.mute} align="center" style={{ marginTop: 22 }}>
        ekatva {Constants.expoConfig?.version}
      </Txt>
      {editing && laptop && session ? (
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
    </Page>
  );
}

/** One fact of the laptop's card: a small label, its value under it (a quarter of a 2×2 grid). */
function Fact({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={s.fact} accessible accessibilityLabel={`${label}: ${value}`}>
      <Txt size={11.5} color={k.mute} lines={1}>
        {label}
      </Txt>
      <Txt w="600" size={14} color={color ?? k.text} lines={1}>
        {value}
      </Txt>
    </View>
  );
}

/**
 * An area of Settings, as a tile like Home's: the icon in its rounded square
 * at the top left, then the name, its value and a line, all on one left edge.
 */
function Tile({
  icon,
  color,
  title,
  value,
  valueColor,
  mono,
  sub,
  icon2 = "chev",
  disabled,
  onPress,
}: {
  icon: IconName;
  color: string;
  title: string;
  value: string;
  valueColor?: string;
  /** The value in the monospace face (an address). */
  mono?: boolean;
  sub: string;
  /** The corner icon: what a tap does (chev: opens a page; pencil: edits here). */
  icon2?: IconName;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${value}, ${sub}`}
      style={({ pressed }) => [
        s.tile,
        { opacity: disabled ? 0.4 : 1 },
        pressed ? { backgroundColor: k.plum } : null,
      ]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View style={s.tileIcon}>
          <Icon name={icon} size={20} color={color} />
        </View>
        <Icon name={icon2} size={15} color={k.mute} />
      </View>
      <View style={{ gap: 1 }}>
        <Txt size={13} color={k.sub} lines={1}>
          {title}
        </Txt>
        {mono ? (
          <Txt
            mono
            size={12.5}
            color={valueColor ?? k.text}
            lines={2}
            style={{ marginVertical: 3 }}
          >
            {value}
          </Txt>
        ) : (
          <Txt display w="700" size={18} color={valueColor ?? k.text} lines={1}>
            {value}
          </Txt>
        )}
        <Txt size={12} color={k.mute} lines={1}>
          {sub}
        </Txt>
      </View>
    </Pressable>
  );
}

/** Lock now, Pair another: a pill as tall as the slider under it. */
function Pill2({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [s.pill, pressed ? { backgroundColor: k.plum } : null]}
    >
      <Icon name={icon} size={19} color={k.brass2} />
      <Txt w="600" size={14.5}>
        {label}
      </Txt>
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: k.line,
    borderRadius: 26,
    padding: 16,
    gap: 14,
    overflow: "hidden",
    backgroundColor: k.tile,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  facts: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  fact: {
    flexBasis: "47%",
    flexGrow: 1,
    gap: 2,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: k.lift,
  },
  keyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 12,
    paddingRight: 4,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: k.line,
  },
  eye: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 12 },
  tile: {
    flexBasis: "47%",
    flexGrow: 1,
    borderWidth: 1,
    borderColor: k.line,
    borderRadius: 24,
    padding: 14,
    gap: 12,
    backgroundColor: k.tile,
  },
  tileIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: k.plum,
    alignItems: "center",
    justifyContent: "center",
  },
  pill: {
    flex: 1,
    height: 64,
    borderRadius: 32,
    borderWidth: 1,
    borderColor: k.line2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
});
