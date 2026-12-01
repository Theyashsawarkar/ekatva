/**
 * History's search, sort and filter chips (both lists): a search (any words,
 * any order, any case) with a clear button, the sort beside it (newest or
 * oldest first, tap to flip), and a row of chips, one chosen at a time.
 */
import { type ComponentRef, useRef, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { Icon, type IconName } from "../icon";
import { Txt, useOverlayCloser } from "../lac";
import { font, k } from "../theme";

export type Order = "newest" | "oldest";

/** Any of the search's words, in any order, case-insensitive. */
export const matchesAll = (query: string, hay: string) => {
  const h = hay.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => h.includes(w));
};

export function SearchSort({
  query,
  setQuery,
  placeholder,
  order,
  setOrder,
}: {
  query: string;
  setQuery: (q: string) => void;
  placeholder: string;
  order: Order;
  setOrder: (o: Order) => void;
}) {
  return (
    <View style={s.search}>
      <Icon name="search" size={16} color={k.mute} />
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder={placeholder}
        placeholderTextColor={k.mute}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={placeholder}
        style={s.input}
      />
      {query ? (
        <Pressable onPress={() => setQuery("")} accessibilityLabel="Clear the search" hitSlop={8}>
          <Icon name="close" size={15} color={k.sub} />
        </Pressable>
      ) : null}
      <Pressable
        onPress={() => setOrder(order === "newest" ? "oldest" : "newest")}
        accessibilityRole="button"
        accessibilityLabel={`Sorted ${order} first. Change`}
        style={({ pressed }) => [s.sort, pressed ? { backgroundColor: k.lift } : null]}
      >
        <Txt size={12.5} w="600" color={k.sub}>
          {order === "newest" ? "Newest" : "Oldest"}
        </Txt>
        <Icon name={order === "newest" ? "down" : "up"} size={13} color={k.sub} />
      </Pressable>
    </View>
  );
}

export interface Chip<V extends string> {
  value: V;
  label: string;
  icon?: IconName;
  /** A dot of the colour the chip's entries carry (red failed, green ran…). */
  dot?: string;
}

/** A row of chips, one chosen; scrolls sideways when they don't fit. */
export function Chips<V extends string>({
  value,
  onChange,
  options,
}: {
  value: V;
  onChange: (v: V) => void;
  options: Chip<V>[];
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 6, paddingRight: 4 }}
      style={{ flexGrow: 0 }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            style={[s.chip, on ? { backgroundColor: k.text, borderColor: k.text } : null]}
          >
            {o.icon ? <Icon name={o.icon} size={14} color={on ? k.ink : k.sub} /> : null}
            {o.dot && !on ? <View style={[s.dot, { backgroundColor: o.dot }]} /> : null}
            <Txt size={13} w="600" color={on ? k.ink : k.sub}>
              {o.label}
            </Txt>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/**
 * A choice beside the search: shows what's chosen (its icon, its name, ▾);
 * a tap opens a small menu over the page with every option, the chosen one
 * ticked. Tap outside (or Back) to close it.
 */
export function Dropdown<V extends string>({
  value,
  onChange,
  options,
  what,
}: {
  value: V;
  onChange: (v: V) => void;
  options: Chip<V>[];
  /** What it chooses, for screen readers ("Sort", "Whose log"). */
  what: string;
}) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ top: number; right: number } | null>(null);
  const ref = useRef<ComponentRef<typeof View>>(null);
  const { width } = useWindowDimensions();
  const now = options.find((o) => o.value === value) ?? options[0];
  // A sheet that opens by itself (a merge, a question) closes the menu first.
  const close = () => setOpen(false);
  useOverlayCloser(open, close);
  const show = () =>
    ref.current?.measureInWindow((x, y, w, h) => {
      setAt({ top: y + h + 6, right: Math.max(8, width - (x + w)) });
      setOpen(true);
    });
  return (
    <>
      <Pressable
        ref={ref}
        onPress={show}
        accessibilityRole="button"
        accessibilityLabel={`${what}: ${now?.label}. Change`}
        style={({ pressed }) => [s.drop, pressed ? { backgroundColor: k.lift } : null]}
      >
        {now?.icon ? <Icon name={now.icon} size={15} color={k.brass2} /> : null}
        <Txt size={13.5} w="600" lines={1} style={{ maxWidth: 92 }}>
          {now?.label}
        </Txt>
        <Icon name="down" size={13} color={k.sub} />
      </Pressable>
      {open && at ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setOpen(false)}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View style={[s.menu, { top: at.top, right: at.right }]}>
            {options.map((o, i) => {
              const on = o.value === value;
              return (
                <Pressable
                  key={o.value}
                  onPress={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                  accessibilityRole="menuitem"
                  accessibilityState={{ selected: on }}
                  style={({ pressed }) => [
                    s.item,
                    i ? { borderTopWidth: 1, borderColor: k.line } : null,
                    pressed ? { backgroundColor: k.lift } : null,
                  ]}
                >
                  {o.icon ? <Icon name={o.icon} size={16} color={on ? k.brass2 : k.sub} /> : null}
                  <Txt size={14.5} w={on ? "600" : "500"} style={{ flex: 1 }}>
                    {o.label}
                  </Txt>
                  {on ? <Icon name="check" size={16} color={k.sage} /> : null}
                </Pressable>
              );
            })}
          </View>
        </Modal>
      ) : null}
    </>
  );
}

/** "Today", "Yesterday", or the date: the heading over a day's entries. */
export function dayOf(ms: number): string {
  const d = new Date(ms);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "long", day: "numeric", month: "short" });
}

const s = StyleSheet.create({
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: k.line2,
    borderRadius: 99,
    paddingLeft: 14,
    paddingRight: 5,
    height: 46,
  },
  input: { flex: 1, color: k.text, fontFamily: font.body, fontSize: 14.5, padding: 0 },
  sort: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 11,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: k.line,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: k.line2,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  drop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 46,
    paddingHorizontal: 13,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: k.line2,
  },
  menu: {
    position: "absolute",
    minWidth: 190,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: k.line2,
    backgroundColor: k.plum,
    overflow: "hidden",
    elevation: 12,
    shadowColor: "#000",
    shadowOpacity: 0.5,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 10 },
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    height: 48,
  },
});
