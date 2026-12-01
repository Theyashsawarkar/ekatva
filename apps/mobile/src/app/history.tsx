/**
 * Settings → History (2026-12-01): the root requests (what agents asked to
 * run, and how each ended) or the action log of both devices, one at a time.
 * The ⇄ at the top right switches between them; the title says which is
 * shown. Each has its own search, sort and filters. Opens on the root
 * requests; `?show=log` opens on the log.
 */
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { ActionLog } from "../ui/history/action-log";
import { RootRequests } from "../ui/history/root-requests";
import { Icon } from "../ui/icon";
import { Navbar, Page, Txt } from "../ui/lac";
import { k } from "../ui/theme";

type Show = "root" | "log";

export default function History() {
  const { show } = useLocalSearchParams<{ show?: string }>();
  const [what, setWhat] = useState<Show>(show === "log" ? "log" : "root");
  // The root requests are just "History" (the page's own name); the log is the other.
  const other = what === "root" ? "Action log" : "History";
  return (
    <Page scroll={false}>
      <Navbar
        back="Settings"
        mid={what === "root" ? "History" : "Action log"}
        right={
          <Pressable
            onPress={() => setWhat(what === "root" ? "log" : "root")}
            accessibilityRole="button"
            accessibilityLabel={`Switch to the ${other.toLowerCase()}`}
            hitSlop={8}
            style={({ pressed }) => [s.swap, pressed ? { backgroundColor: k.lift } : null]}
          >
            <Icon name="swap" size={18} color={k.brass2} />
          </Pressable>
        }
      />
      <Txt size={12.5} color={k.mute} style={{ marginTop: -6, marginBottom: 12, marginLeft: 2 }}>
        ⇄ for the {what === "root" ? "action log" : "history"}
      </Txt>
      <View style={{ flex: 1 }}>{what === "root" ? <RootRequests /> : <ActionLog />}</View>
    </Page>
  );
}

const s = StyleSheet.create({
  swap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: k.line2,
    alignItems: "center",
    justifyContent: "center",
  },
});
