/**
 * The parts every question is drawn with (2026-12-14), so a question looks
 * and answers the same wherever it shows: the sheet over any screen, the dock
 * on the agent's own page, the tile on Agents.
 *
 * - What it's about first (`QuestionContext`): a permission prompt's words
 *   alone ("Do you want to proceed?") don't say what you'd allow.
 * - The options as rows with a round mark (`OptionRow`): a tap picks one,
 *   and only the button under them, which says the answer, sends it.
 */
import { Pressable, StyleSheet, View } from "react-native";
import { Icon } from "../icon";
import { Txt } from "../lac";
import { font, k } from "../theme";

/** "Bash command\n\npnpm test\nRun the tests": a title, then what it'd run or change. */
export function QuestionContext({ context, lines }: { context?: string; lines?: number }) {
  const all = (context ?? "").split("\n");
  const title = all[0]?.trim() ?? "";
  const body = all
    .slice(1)
    .join("\n")
    .replace(/^\n+|\n+$/g, "");
  if (!title && !body) return null;
  return (
    <View style={q.context} accessibilityLabel={`About: ${(context ?? "").replace(/\n+/g, ". ")}`}>
      {title ? (
        <Txt size={11.5} w="600" color={k.mute} style={{ letterSpacing: 0.6 }} lines={1}>
          {title.toUpperCase()}
        </Txt>
      ) : null}
      {body ? (
        <Txt style={q.code} color={k.text} lines={lines}>
          {body}
        </Txt>
      ) : null}
    </View>
  );
}

/** A round mark (pick one) or a square tick (pick several). */
export function Mark({ on, multi = false }: { on: boolean; multi?: boolean }) {
  return (
    <View
      style={[
        q.mark,
        {
          borderRadius: multi ? 7 : 11,
          borderColor: on ? k.text : k.line2,
          backgroundColor: on ? k.text : "transparent",
        },
      ]}
    >
      {on ? multi ? <Icon name="check" size={14} color={k.ink} /> : <View style={q.pip} /> : null}
    </View>
  );
}

/** One answer: its mark, its words, what it means under them. */
export function OptionRow({
  label,
  description,
  on,
  multi = false,
  recommended = false,
  disabled,
  onPress,
}: {
  label: string;
  description?: string;
  on: boolean;
  multi?: boolean;
  recommended?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={multi ? "checkbox" : "radio"}
      accessibilityState={{ checked: on }}
      accessibilityLabel={`${label}${recommended ? ", recommended" : ""}${description ? `. ${description}` : ""}`}
      style={({ pressed }) => [
        q.opt,
        {
          borderColor: on ? k.text : k.line,
          backgroundColor: on || pressed ? k.lift : "transparent",
        },
      ]}
    >
      <Mark on={on} multi={multi} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Txt size={15} w="600">
            {label}
          </Txt>
          {recommended ? (
            <View style={q.rec}>
              <Txt size={10.5} w="700" color={k.brass}>
                Recommended
              </Txt>
            </View>
          ) : null}
        </View>
        {description ? (
          <Txt size={13} color={k.sub} style={{ marginTop: 3, lineHeight: 18 }}>
            {description}
          </Txt>
        ) : null}
      </View>
    </Pressable>
  );
}

/** The button under the options: it says what will be sent. */
export function AnswerButton({
  label,
  busy,
  disabled,
  onPress,
}: {
  label: string;
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={busy || disabled}
      accessibilityRole="button"
      accessibilityState={{ busy: !!busy, disabled: !!disabled }}
      style={({ pressed }) => [q.btn, { opacity: disabled ? 0.45 : pressed || busy ? 0.8 : 1 }]}
    >
      <Txt w="600" size={14.5} color={k.ink} lines={1}>
        {busy ? "Sending…" : label}
      </Txt>
    </Pressable>
  );
}

const q = StyleSheet.create({
  context: {
    borderWidth: 1,
    borderColor: k.line,
    borderRadius: 16,
    backgroundColor: k.ink,
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 5,
    marginBottom: 12,
  },
  code: { fontFamily: font.mono, fontSize: 13, lineHeight: 19 },
  mark: {
    width: 22,
    height: 22,
    marginTop: 1,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  pip: { width: 8, height: 8, borderRadius: 4, backgroundColor: k.ink },
  opt: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    marginTop: 9,
  },
  rec: {
    borderWidth: 1,
    borderColor: `${k.brass}66`,
    borderRadius: 99,
    paddingHorizontal: 7,
    paddingVertical: 1,
  },
  btn: {
    flex: 1,
    borderRadius: 99,
    paddingVertical: 14,
    paddingHorizontal: 20,
    alignItems: "center",
    backgroundColor: k.text,
  },
});
