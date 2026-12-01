/**
 * History's "Root requests": what agents asked to run (root or as you), and
 * how each ended, here or on the laptop. Search (the reason, the commands,
 * who asked), newest or oldest first, a chip for ran · failed · denied ·
 * expired, grouped by day. Each says what it was for; tap one for what ran.
 */
import type { RootHistoryEntry } from "@ekatva/protocol";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { Item, List, Txt } from "../lac";
import { answeredBy, lookOf, Outcome } from "../root-outcome";
import { useApp, useLink, usePoll } from "../state";
import { k } from "../theme";
import { Chips, dayOf, matchesAll, type Order, SearchSort } from "./tools";

type Status = "all" | "ran" | "failed" | "denied" | "expired";

const time = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function statusOf(h: RootHistoryEntry): Exclude<Status, "all"> {
  if (h.status === "completed")
    return h.commands.some((c) => c.state === "failed") ? "failed" : "ran";
  if (h.status === "timeout") return "expired";
  if (h.status === "denied") return "denied";
  return "failed";
}

export function RootRequests() {
  const { session } = useApp();
  const link = useLink();
  const client = link.status === "online" ? session?.link.client : null;
  const history = usePoll(() => client?.root.history.query() ?? null, [client], 10_000);
  const [open, setOpen] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<Order>("newest");
  const [status, setStatus] = useState<Status>("all");

  const all = history.data ?? [];
  const shown = all
    .filter((h) => status === "all" || statusOf(h) === status)
    .filter((h) =>
      matchesAll(query, `${h.reason} ${h.requester} ${h.commands.map((c) => c.cmd).join(" ")}`),
    )
    .sort((a, b) => (order === "newest" ? b.at - a.at : a.at - b.at) || a.id.localeCompare(b.id));
  // Grouped by day, in the order shown.
  const days: { day: string; items: RootHistoryEntry[] }[] = [];
  for (const h of shown) {
    const day = dayOf(h.at);
    const last = days.at(-1);
    if (last?.day === day) last.items.push(h);
    else days.push({ day, items: [h] });
  }

  return (
    <ScrollView
      contentContainerStyle={{ paddingBottom: 120, gap: 10 }}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <SearchSort
        query={query}
        setQuery={setQuery}
        placeholder="Search what ran, and why"
        order={order}
        setOrder={setOrder}
      />
      <Chips
        value={status}
        onChange={setStatus}
        options={[
          { value: "all", label: "All" },
          { value: "ran", label: "Ran", dot: k.sage },
          { value: "failed", label: "Failed", dot: k.rose },
          { value: "denied", label: "Denied", dot: k.mute },
          { value: "expired", label: "Expired", dot: k.amber },
        ]}
      />
      {!client ? (
        <Txt size={14} color={k.sub}>
          Not connected: the history is on the laptop.
        </Txt>
      ) : null}
      {history.error ? (
        <Txt size={14} color={k.rose}>
          {history.error}
        </Txt>
      ) : null}
      {client && history.data && !shown.length ? (
        <Txt size={14} color={k.sub} align="center" style={{ marginTop: 20 }}>
          {query
            ? `Nothing matches “${query}”.`
            : status !== "all"
              ? "None of these."
              : "No root requests yet."}
        </Txt>
      ) : null}
      {days.map((d) => (
        <View key={d.day} style={{ gap: 8 }}>
          <Txt size={11.5} w="600" color={k.mute} style={{ letterSpacing: 0.7, marginLeft: 4 }}>
            {d.day.toUpperCase()}
          </Txt>
          <List>
            {d.items.map((x) => {
              const look = lookOf(x);
              const what = x.reason.trim();
              return (
                <View key={x.id}>
                  <Item
                    glyph={look.icon}
                    glyphColor={look.color}
                    title={what ? (what.length > 70 ? `${what.slice(0, 68)}…` : what) : look.title}
                    sub={`${what ? `${look.title} · ` : ""}${x.requester}, ${answeredBy(x)}`}
                    right={
                      <Txt mono size={11.5} color={k.mute}>
                        {time(x.at)}
                      </Txt>
                    }
                    label={`${look.title}: ${what || x.requester}, ${answeredBy(x)}, ${time(x.at)}`}
                    onPress={() => setOpen(open === x.id ? null : x.id)}
                    style={open === x.id ? { backgroundColor: k.plum } : undefined}
                  />
                  {open === x.id ? (
                    <View style={{ padding: 14, paddingTop: 4, backgroundColor: k.plum }}>
                      <Outcome h={x} />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </List>
        </View>
      ))}
      <Txt size={12.5} color={k.mute} align="center" style={{ marginTop: 8 }}>
        Every request and how it ended, on both devices. Passwords are never kept.
      </Txt>
    </ScrollView>
  );
}
