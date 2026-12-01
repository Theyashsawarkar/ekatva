/**
 * Files' storage tile (2026-12-01, F1 in ~/Documents/mockups/ekatva-files-f1.html),
 * the same for the laptop and this phone: whose disk it is (its icon in a
 * rounded square, its name, what it is), the free space, and a bar split by
 * what fills it (pictures, videos, music, APKs, archives, PDFs & documents,
 * then apps & other: the rest of the used space), each kind's size under it.
 * Tap a kind for its biggest files.
 */
import type { FileKind } from "@ekatva/protocol";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon, type IconName } from "../icon";
import { Txt } from "../lac";
import { k } from "../theme";

export const KIND_LOOK: Record<FileKind, { label: string; color: string; icon: IconName }> = {
  pictures: { label: "Pictures", color: k.kPictures, icon: "image" },
  videos: { label: "Videos", color: k.kVideos, icon: "video" },
  music: { label: "Music", color: k.kMusic, icon: "music" },
  apks: { label: "APKs", color: k.kApks, icon: "apps" },
  archives: { label: "Archives", color: k.kArchives, icon: "folder" },
  docs: { label: "PDFs & docs", color: k.kDocs, icon: "doc" },
};

/** "80 GB", "640 MB", "1.2 TB": a size, short. */
export function size(b: number): string {
  if (b >= 1e12) return `${(b / 1e12).toFixed(1)} TB`;
  if (b >= 1e10) return `${Math.round(b / 1e9)} GB`;
  if (b >= 1e9) return `${(b / 1e9).toFixed(1)} GB`;
  if (b >= 1e6) return `${Math.round(b / 1e6)} MB`;
  if (b >= 1e3) return `${Math.round(b / 1e3)} kB`;
  return b > 0 ? `${Math.round(b)} B` : "0 B";
}

export function StorageTile({
  device,
  name,
  sub,
  total,
  free,
  kinds,
  onKind,
  note,
}: {
  device: "laptop" | "phone";
  name: string;
  sub: string;
  total: number;
  free: number;
  /** Each kind's size; null before the first scan (then: used and free only). */
  kinds: { kind: FileKind; bytes: number }[] | null;
  onKind: (kind: FileKind) => void;
  /** Why the kinds aren't shown (and what to tap), instead of "used". */
  note?: { text: string; onPress?: () => void };
}) {
  const tone = device === "laptop" ? k.steel : k.sage;
  const used = Math.max(0, total - free);
  const shown = (kinds ?? []).filter((x) => x.bytes > 0).sort((a, b) => b.bytes - a.bytes);
  const known = shown.reduce((n, x) => n + x.bytes, 0);
  const other = Math.max(0, used - known);
  const pct = (b: number) => (total > 0 ? `${Math.max(0.5, (b / total) * 100)}%` : "0%");
  return (
    <View style={s.tile}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={s.badge}>
          <Icon name={device === "laptop" ? "laptop" : "phone"} size={21} color={tone} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt display w="700" size={22} lines={1} style={{ letterSpacing: -0.3 }}>
            {name}
          </Txt>
          <Txt size={12.5} color={k.mute} lines={1}>
            {sub}
          </Txt>
        </View>
      </View>
      <View
        style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}
        accessible
        accessibilityLabel={`${size(free)} free of ${size(total)}`}
      >
        <Txt display w="700" size={28} style={{ letterSpacing: -0.5 }}>
          {size(free)}
        </Txt>
        <Txt w="500" size={14.5} color={k.sub}>
          free of {size(total)}
        </Txt>
      </View>
      <View style={s.bar}>
        {kinds ? (
          <>
            {shown.map((x) => (
              <View
                key={x.kind}
                style={{
                  width: pct(x.bytes) as `${number}%`,
                  backgroundColor: KIND_LOOK[x.kind].color,
                }}
              />
            ))}
            <View style={{ width: pct(other) as `${number}%`, backgroundColor: k.mute }} />
          </>
        ) : (
          <View style={{ width: pct(used) as `${number}%`, backgroundColor: tone }} />
        )}
      </View>
      <View style={s.legend}>
        {kinds ? (
          <>
            {shown.map((x) => (
              <Pressable
                key={x.kind}
                onPress={() => onKind(x.kind)}
                accessibilityRole="button"
                accessibilityLabel={`${KIND_LOOK[x.kind].label}: ${size(x.bytes)}. Show the biggest`}
                hitSlop={4}
                style={({ pressed }) => [s.item, pressed ? { opacity: 0.6 } : null]}
              >
                <View style={[s.dot, { backgroundColor: KIND_LOOK[x.kind].color }]} />
                <Txt size={12.5} color={k.sub}>
                  {KIND_LOOK[x.kind].label}{" "}
                  <Txt size={12.5} w="600">
                    {size(x.bytes)}
                  </Txt>
                </Txt>
              </Pressable>
            ))}
            <View style={s.item}>
              <View style={[s.dot, { backgroundColor: k.mute }]} />
              <Txt size={12.5} color={k.sub}>
                {device === "phone" ? "Apps & other" : "Other"}{" "}
                <Txt size={12.5} w="600">
                  {size(other)}
                </Txt>
              </Txt>
            </View>
          </>
        ) : (
          <View style={s.item}>
            <View style={[s.dot, { backgroundColor: tone }]} />
            <Txt size={12.5} color={k.sub}>
              Used{" "}
              <Txt size={12.5} w="600">
                {size(used)}
              </Txt>
              {device === "laptop" ? " · by kind after the first scan" : ""}
            </Txt>
          </View>
        )}
        {note ? (
          <Pressable
            onPress={note.onPress}
            disabled={!note.onPress}
            accessibilityRole={note.onPress ? "button" : undefined}
            accessibilityLabel={note.text}
            hitSlop={6}
            style={({ pressed }) => [
              s.item,
              { flexBasis: "100%" },
              pressed ? { opacity: 0.6 } : null,
            ]}
          >
            <Icon name="warn" size={13} color={k.amber} />
            <Txt size={12.5} color={k.amber} style={{ flexShrink: 1 }}>
              {note.text}
              {note.onPress ? " ›" : ""}
            </Txt>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  tile: {
    borderWidth: 1,
    borderColor: k.line,
    borderRadius: 24,
    padding: 16,
    gap: 12,
    backgroundColor: k.tile,
  },
  badge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: k.plum2,
    alignItems: "center",
    justifyContent: "center",
  },
  bar: {
    height: 10,
    borderRadius: 99,
    backgroundColor: k.plum2,
    overflow: "hidden",
    flexDirection: "row",
  },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 7 },
  item: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
