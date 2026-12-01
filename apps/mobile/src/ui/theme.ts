/**
 * Lacquer and brass (see ~/Documents/mockups/ekatva-prototype.html), true
 * dark, design B (2026-11-28, ~/Documents/mockups/ekatva-true-black.html):
 * everything pure black (an OLED turns those pixels off), panels and tiles
 * drawn only by a fine warm hairline; colour only where it means something:
 *   brass  where you are, actions     sage   working, done
 *   amber  an agent asks you          rose   root, danger
 *   steel  the connection             cool   jyoti Akhaṇḍa
 *   ember  jyoti Nandādīpa, held keys
 * `k` holds the design's own tokens; `c` keeps the older names (pointing at
 * the same palette) for code that still uses them.
 * Colours used with an alpha suffix (`${k.rose}2e`) must stay #rrggbb.
 */
/**
 * Which palette: the phone's light or dark setting, read once as the app
 * starts (every screen's styles are made then); when it changes, the app's
 * JS reloads in place (app/_layout.tsx), so the whole app takes the other.
 * Without React Native (tests) it's dark.
 */
function phoneScheme(): "light" | "dark" {
  try {
    // biome-ignore lint/suspicious/noExplicitAny: React Native isn't there in tests
    const rn = require("react-native") as any;
    return rn.Appearance?.getColorScheme?.() === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}
export const mode: "light" | "dark" = phoneScheme();

const DARK = {
  /** Pure black: the page, and what sits flush with it. */
  bg: "#000000",
  ink: "#000000",
  /** Panels and tiles: black too (design B), drawn by their hairline, `edge`. */
  ink2: "#000000",
  /** Raised for a moment: pressed, a well, a chip. */
  plum: "#141117",
  plum2: "#211c26",
  /** The terminal's own black: true black too. */
  term: "#000000",
  line: "rgba(236,224,206,0.14)",
  line2: "rgba(236,224,206,0.24)",
  /** Design B: a tile's surface, its hairline, and what's pressed or chosen. */
  tile: "#000000",
  edge: "rgba(236,224,206,0.14)",
  lift: "rgba(236,224,206,0.08)",
  text: "#efe7dc",
  sub: "#b9ad9f",
  // 4.5:1 on ink and ink2 for small text (was #857a6e, ~4.4:1).
  mute: "#958a7d",
  brass: "#cdb38a",
  brass2: "#e3cfa9",
  sage: "#9cbf9a",
  amber: "#e3a857",
  rose: "#e2706d",
  steel: "#8ea8c6",
  cool: "#86aee0",
  /** Jyoti at rest (Śānta): the unlit lamp's lilac-grey. */
  rest: "#cbbfd8",
  ember: "#e58b52",
  /** Text on a filled colour: each colour's own dark. */
  onSage: "#152013",
  onAmber: "#2a1d0c",
  onRose: "#2a0f0e",
  onCool: "#0f1a29",
  onEmber: "#2b1305",
  /** A volume or brightness level's fill. */
  fill: "#e9dfd1",
  /** What fills a disk, by kind (Files' bar): a colour each, none a meaning colour. */
  kPictures: "#8ea8c6",
  kVideos: "#b49ac9",
  kMusic: "#e58b52",
  kApks: "#7fb8b0",
  kArchives: "#c7b3a1",
  kDocs: "#d7a3c4",
};

/**
 * Lacquer and brass by day (2026-11-28): warm parchment, never glaring white;
 * the panels a step brighter than the page, dark ink for text, brass and the
 * meaning colours deepened to keep their contrast (mute: 4.5:1 on ink2). The
 * terminal stays black (its colours are made for it), and the Home tiles that
 * are pictures (Jyoti, the record) keep their own dark.
 */
const LIGHT: typeof DARK = {
  bg: "#e9e2d6",
  ink: "#f3eee5",
  ink2: "#fbf8f2",
  plum: "#e8e0d3",
  plum2: "#ddd3c4",
  term: "#000000",
  line: "rgba(40,30,45,0.10)",
  line2: "rgba(40,30,45,0.18)",
  tile: "#fbf8f2",
  edge: "rgba(40,30,45,0.12)",
  lift: "rgba(40,30,45,0.06)",
  text: "#1f1a24",
  sub: "#564c55",
  mute: "#6c6166",
  brass: "#8a6a3a",
  brass2: "#75562a",
  sage: "#3d7549",
  amber: "#975c0e",
  rose: "#ad3a37",
  steel: "#44658a",
  cool: "#2c67a0",
  rest: "#76688c",
  ember: "#ae4f1c",
  onSage: "#f3faf1",
  onAmber: "#fff7ea",
  onRose: "#fff2f1",
  onCool: "#f1f6ff",
  onEmber: "#fff3ea",
  fill: "#3a3140",
  kPictures: "#44658a",
  kVideos: "#6f5591",
  kMusic: "#ae4f1c",
  kApks: "#2f7a70",
  kArchives: "#7c6450",
  kDocs: "#9a4a78",
};

/** The palette in use (light or dark, as the phone was when the app started). */
export const k = mode === "light" ? LIGHT : DARK;

/** Corner radii. */
export const r = { s: 14, m: 20, l: 28, tile: 26 };

/** Families by role: the font files' names, built in by the expo-font plugin (app.json). */
export const font = {
  display: "Bricolage-700",
  displaySemi: "Bricolage-600",
  body: "Onest-400",
  medium: "Onest-500",
  semi: "Onest-600",
  bold: "Onest-700",
  deva: "Tiro-400",
  mono: "JetBrainsMono-400",
  monoSemi: "JetBrainsMono-600",
};

/** The older names, on the new palette. */
export const c = {
  crust: k.bg,
  base: k.ink,
  surface: k.ink2,
  overlay: k.plum,
  muted: "#4a4150",
  subtle: k.mute,
  dim: k.sub,
  text: k.text,
  sub: "#d6ccbf",
  accent: k.brass2,
  blue: k.brass2,
  indigo: "#a99bc9",
  teal: k.steel,
  green: k.sage,
  yellow: k.amber,
  gold: k.amber,
  orange: k.amber,
  red: k.rose,
  rose: k.rose,
  pink: k.rose,
  purple: "#b49ac9",
  gray: k.mute,
  line: k.line,
  glass: k.ink2,
  glassEdge: k.line,
  glassTop: k.line2,
};

/** Kept for older code: flat pairs on the new palette (the design has no gradient washes). */
export const grad = {
  action: [k.brass2, k.brass] as const,
  on: [k.cool, k.cool] as const,
  strong: [k.ember, k.ember] as const,
  needs: [`${k.amber}22`, `${k.amber}12`, k.ink2] as const,
  glass: [k.ink2, k.ink2] as const,
};
