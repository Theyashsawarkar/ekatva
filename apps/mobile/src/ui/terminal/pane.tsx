/**
 * The terminal's screen: what tmux shows in the window, in its colours, with
 * the cursor as a brass block. The window keeps the laptop's width: the text
 * shrinks to fit it (down to a readable size), then scrolls sideways.
 *
 * Scrolling up reads the window's whole history back (2026-12-14): the screen
 * comes with a few hundred lines above it, and reaching the top asks for the
 * page before them, all the way to the first line tmux kept. Lines are a
 * virtual list keyed by their place in that history, so a page arriving
 * above, or new output below, leaves the line you're reading where it is.
 */
import type { TerminalScreen } from "@ekatva/protocol";
import { memo, type ReactNode, useCallback, useMemo, useRef, useState } from "react";
import { FlatList, ScrollView, Text, View } from "react-native";
import { BG, FG, parseAnsi, type Run, type Style } from "../ansi";
import { Txt } from "../lac";
import { font, k } from "../theme";

/** The design's size; smaller only to fit a wide window, never under MIN. */
const SIZE = 12.5;
const MIN = 7.5;
/** JetBrains Mono's advance, in em. */
const ADVANCE = 0.6;
const PAD = 12;

/** Older lines read back: `lines` from line `first` of the history, the screen pinned at `from`. */
export interface ReadBack {
  tab: string;
  from: number;
  first: number;
  lines: Run[][];
  busy: boolean;
}

function textStyle(s: Style) {
  const fg = s.inverse ? (s.bg ?? BG) : (s.fg ?? FG);
  const bg = s.inverse ? (s.fg ?? FG) : s.bg;
  return {
    color: fg,
    ...(bg ? { backgroundColor: bg } : {}),
    ...(s.bold ? { fontFamily: font.monoSemi } : {}),
    ...(s.dim ? { opacity: 0.6 } : {}),
    ...(s.italic ? { fontStyle: "italic" as const } : {}),
    ...(s.underline ? { textDecorationLine: "underline" as const } : {}),
  };
}

const cursorStyle = { backgroundColor: k.brass, color: BG };

type Row = { key: number; runs: (Run & { i: number })[] };
const numbered = (runs: Run[]) => runs.map((r, i) => ({ ...r, i }));

export function Pane({
  screen,
  older = null,
  onTop,
  onBottom,
  denied,
}: {
  screen: TerminalScreen | null;
  /** Lines read back above the screen's own. */
  older?: ReadBack | null;
  /** Scrolled near the top of what's here (read the page before it). */
  onTop?: () => void;
  /** Back at the bottom (the lines read back can go). */
  onBottom?: () => void;
  denied?: ReactNode;
}) {
  const [width, setWidth] = useState(0);
  const list = useRef<FlatList<Row> | null>(null);
  const atBottom = useRef(true);
  const dragged = useRef(false);

  // Where the screen's first line sits in the window's history (a laptop from
  // before 2026-12-14 doesn't say: its lines are numbered from 0).
  const live = screen?.history !== undefined ? screen.history - screen.above : 0;
  const own = useMemo(
    () => parseAnsi(screen?.text ?? "").map((runs, n) => ({ key: live + n, runs: numbered(runs) })),
    [screen?.text, live],
  );
  // The pages read back join the screen only where they meet it.
  const joined = !!older && older.from === live && older.lines.length > 0;
  const before = useMemo(
    () =>
      joined && older
        ? older.lines.map((runs, n) => ({ key: older.first + n, runs: numbered(runs) }))
        : [],
    [joined, older],
  );
  const rows = useMemo(() => (before.length ? [...before, ...own] : own), [before, own]);

  const cols = screen?.cols ?? 0;
  const fit = cols && width ? (width - PAD * 2) / (cols * ADVANCE) : SIZE;
  const size = Math.max(MIN, Math.min(SIZE, Math.floor(fit * 10) / 10));
  const lineH = Math.round(size * 1.55 * 10) / 10;
  const wide = cols * size * ADVANCE + PAD * 2 > width + 1;
  const cursorKey = screen ? live + screen.above + screen.cursor.y : -1;
  const cursorX = screen?.cursor.x ?? -1;
  const first = joined && older ? older.first : live;
  const top =
    !screen?.history || first <= 0
      ? screen?.history
        ? "The start of this window's history"
        : null
      : older?.busy
        ? "Reading back…"
        : null;

  const renderItem = useCallback(
    ({ item }: { item: Row }) => (
      <Line
        runs={item.runs}
        size={size}
        lineH={lineH}
        cursor={item.key === cursorKey ? cursorX : -1}
      />
    ),
    [size, lineH, cursorKey, cursorX],
  );
  const header = top ? (
    <Txt size={11.5} color={k.mute} style={{ height: lineH * 2, paddingTop: 2 }}>
      {top}
    </Txt>
  ) : null;
  const headerH = top ? lineH * 2 : 0;

  const lines = (
    <FlatList
      ref={list}
      data={rows}
      keyExtractor={(r) => String(r.key)}
      renderItem={renderItem}
      extraData={renderItem}
      getItemLayout={(_, index) => ({
        length: lineH,
        offset: PAD + headerH + lineH * index,
        index,
      })}
      ListHeaderComponent={header ?? undefined}
      contentContainerStyle={{ padding: PAD }}
      style={wide ? { width: cols * size * ADVANCE + PAD * 2 } : undefined}
      showsVerticalScrollIndicator={false}
      initialNumToRender={80}
      maxToRenderPerBatch={80}
      windowSize={9}
      // A page arriving above, or the screen's lines moving up with new
      // output, keeps the line you're reading where it is.
      maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
      onScrollBeginDrag={() => {
        dragged.current = true;
      }}
      onScroll={(e) => {
        const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
        const bottom = contentOffset.y + layoutMeasurement.height >= contentSize.height - 40;
        if (bottom && !atBottom.current) onBottom?.();
        atBottom.current = bottom;
        if (dragged.current && contentOffset.y < layoutMeasurement.height * 2) onTop?.();
      }}
      scrollEventThrottle={100}
      onContentSizeChange={() => atBottom.current && list.current?.scrollToEnd({ animated: false })}
    />
  );

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: BG,
        borderWidth: 1,
        borderColor: k.line,
        borderRadius: 18,
        overflow: "hidden",
      }}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityLabel="The terminal's screen"
    >
      {denied ??
        (wide ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {lines}
          </ScrollView>
        ) : (
          lines
        ))}
    </View>
  );
}

/** The cursor's line: its runs, with the character under the cursor drawn as a block. */
function withCursor(runs: (Run & { i: number })[], x: number) {
  const out: ReactNode[] = [];
  let col = 0;
  let drawn = false;
  for (const r of runs) {
    const end = col + r.text.length;
    if (!drawn && x >= col && x < end) {
      const at = x - col;
      if (at)
        out.push(
          <Text key={`${r.i}a`} style={textStyle(r.style)}>
            {r.text.slice(0, at)}
          </Text>,
        );
      out.push(
        <Text key={`${r.i}c`} style={cursorStyle}>
          {r.text[at]}
        </Text>,
      );
      if (at + 1 < r.text.length)
        out.push(
          <Text key={`${r.i}b`} style={textStyle(r.style)}>
            {r.text.slice(at + 1)}
          </Text>,
        );
      drawn = true;
    } else
      out.push(
        <Text key={r.i} style={textStyle(r.style)}>
          {r.text}
        </Text>,
      );
    col = end;
  }
  if (!drawn) {
    out.push(" ".repeat(Math.max(0, x - col)));
    out.push(
      <Text key="c" style={cursorStyle}>
        {" "}
      </Text>,
    );
  }
  return out;
}

/** Columns and rows that fit a pane of this size at the design's text size (for new sessions). */
export function fitting(w: number, h: number) {
  return {
    cols: Math.max(20, Math.min(400, Math.floor((w - PAD * 2) / (SIZE * ADVANCE)))),
    rows: Math.max(5, Math.min(200, Math.floor((h - PAD * 2) / (SIZE * 1.55)))),
  };
}

type Runs = ReturnType<typeof parseAnsi>[number];

/**
 * One line of the screen. Re-drawn only when its text, the size or the cursor
 * on it changes: a clock ticking in a corner redraws one line, not the screen.
 */
const Line = memo(
  function Line({
    runs,
    size,
    lineH,
    cursor,
  }: {
    runs: (Runs[number] & { i: number })[];
    size: number;
    lineH: number;
    cursor: number;
  }) {
    return (
      <Text
        numberOfLines={1}
        style={{
          fontFamily: font.mono,
          fontSize: size,
          lineHeight: lineH,
          color: FG,
          includeFontPadding: false,
        }}
      >
        {cursor >= 0
          ? withCursor(runs, cursor)
          : runs.map((r) => (
              <Text key={r.i} style={textStyle(r.style)}>
                {r.text}
              </Text>
            ))}
        {runs.length ? "" : " "}
      </Text>
    );
  },
  (a, b) =>
    a.size === b.size &&
    a.lineH === b.lineH &&
    a.cursor === b.cursor &&
    a.runs.length === b.runs.length &&
    a.runs.every((r, i) => {
      const o = b.runs[i];
      return !!o && o.text === r.text && JSON.stringify(o.style) === JSON.stringify(r.style);
    }),
);
