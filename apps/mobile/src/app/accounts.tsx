/**
 * Every Claude account (vesha): its plan, its 5-hour and weekly limits with
 * when each resets, and Use this one (resuming it first when paused), Pause
 * or Resume; the auto-switch; the folder rules. Straight to vesha on the
 * laptop, not through an agent. Each change is undoable from the action log.
 */
import type { Accounts } from "@ekatva/protocol";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { Bar, Initial, outOf } from "../ui/agents/accounts";
import { errorText } from "../ui/errors";
import { Sheet, Toggle, Txt, toast } from "../ui/lac";
import { useApp, useLink, usePoll } from "../ui/state";
import { k } from "../ui/theme";

export default function AccountsSheet() {
  const { session } = useApp();
  const link = useLink();
  const client = link.status === "online" ? session?.link.client : null;
  const [fresh, setFresh] = useState<Accounts | null>(null);
  const got = usePoll(
    () => client?.accounts.get.query({ fresh: false }) ?? null,
    [client],
    30_000,
    {
      key: "accounts.get",
    },
  );
  const s = fresh ?? got.data;
  const [busy, setBusy] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  // On open, ask vesha for usage now (its cache can be a few minutes old).
  useEffect(() => {
    if (!client) return;
    client.accounts.get.query({ fresh: true }).then(setFresh, () => undefined);
  }, [client]);

  const act = async (what: string, f: () => Promise<Accounts> | undefined) => {
    setBusy(what);
    try {
      const r = await f();
      if (r) setFresh(r);
      got.reload();
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Sheet title="Claude accounts">
      <Txt size={13} color={k.sub} style={{ marginTop: -8, marginBottom: 14 }}>
        Straight to vesha on the laptop, not through an agent.
      </Txt>
      {!s ? (
        <Txt size={14} color={got.error ? k.rose : k.sub}>
          {got.error ?? "Asking vesha…"}
        </Txt>
      ) : (
        <>
          {s.auto !== null ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                borderWidth: 1,
                borderColor: k.line,
                borderRadius: 18,
                padding: 14,
                marginBottom: 14,
              }}
            >
              <View style={{ flex: 1 }}>
                <Txt w="600" size={14.5}>
                  Switch by itself at the limit
                </Txt>
                <Txt size={12.5} color={k.sub} style={{ marginTop: 2, lineHeight: 18 }}>
                  {s.watcher === false
                    ? "The watcher isn't running on the laptop (vesha service install)."
                    : `At ${s.switchAt ?? 95}%, to ${s.accounts.find((a) => a.next && !a.active)?.name ?? "the account with the most room"}${s.accounts.some((a) => a.next && !a.active) ? " (the most room left)" : ""}. Paused ones are skipped.`}
                </Txt>
              </View>
              <Toggle
                on={s.auto}
                disabled={!!busy}
                onChange={(on) => void act("auto", () => client?.accounts.auto.mutate({ on }))}
                label="Switch by itself at the limit"
              />
            </View>
          ) : null}

          {s.accounts.map((a) => {
            const out = outOf(a);
            return (
              <View
                key={a.name}
                style={{
                  borderWidth: 1,
                  borderColor: a.active ? k.line2 : k.line,
                  backgroundColor: a.active ? k.lift : "transparent",
                  borderRadius: 20,
                  padding: 14,
                  marginBottom: 10,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Initial name={a.name} />
                  <View style={{ flex: 1 }}>
                    <Txt w="600" size={15}>
                      {a.name}
                    </Txt>
                    <Txt size={12} color={k.sub}>
                      {a.plan}
                      {s.folders.some((f) => f.account === a.name)
                        ? ` · ${s.folders
                            .filter((f) => f.account === a.name)
                            .map((f) => f.folder)
                            .join(", ")} always use it`
                        : ""}
                    </Txt>
                  </View>
                  <Chip
                    text={
                      a.active
                        ? "In use"
                        : a.paused
                          ? "Paused"
                          : out
                            ? "At its limit"
                            : a.next
                              ? s.auto
                                ? "→ Next"
                                : "Next up"
                              : null
                    }
                    color={a.active ? k.text : out ? k.rose : a.next && s.auto ? k.sage : k.sub}
                  />
                </View>
                {a.error ? (
                  <Txt size={12} color={k.amber} style={{ marginTop: 8 }}>
                    {a.error}
                  </Txt>
                ) : null}
                <View style={{ flexDirection: "row", gap: 14, marginTop: 12 }}>
                  <Bar label="5 h" l={a.fiveHour} now={now} />
                  <Bar label="Week" l={a.week} now={now} />
                </View>
                <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
                  {a.active ? null : (
                    <Act
                      label={a.paused ? "Resume and use" : "Use this one"}
                      solid={!out}
                      disabled={!!busy || !!out}
                      busy={busy === `use ${a.name}`}
                      onPress={() =>
                        void act(`use ${a.name}`, () =>
                          client?.accounts.use.mutate({ name: a.name }),
                        ).then(() => toast(`Claude now uses ${a.name}`))
                      }
                    />
                  )}
                  <Act
                    label={a.paused ? "Resume" : "Pause"}
                    disabled={!!busy}
                    busy={busy === `pause ${a.name}`}
                    onPress={() =>
                      void act(`pause ${a.name}`, () =>
                        client?.accounts.pause.mutate({ name: a.name, paused: !a.paused }),
                      )
                    }
                  />
                </View>
              </View>
            );
          })}
          <Txt size={12} color={k.mute} style={{ marginTop: 4, lineHeight: 18 }}>
            Sessions already running move to the new account with their next message.
          </Txt>
        </>
      )}
    </Sheet>
  );
}

function Chip({ text, color }: { text: string | null; color: string }) {
  if (!text) return null;
  return (
    <View
      style={{
        borderWidth: 1,
        borderColor: `${color}80`,
        borderRadius: 99,
        paddingHorizontal: 8,
        paddingVertical: 3,
      }}
    >
      <Txt size={11} w="600" color={color}>
        {text}
      </Txt>
    </View>
  );
}

function Act({
  label,
  onPress,
  solid,
  disabled,
  busy,
}: {
  label: string;
  onPress: () => void;
  solid?: boolean;
  disabled?: boolean;
  busy?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      style={({ pressed }) => ({
        borderRadius: 99,
        paddingVertical: 9,
        paddingHorizontal: 15,
        borderWidth: 1,
        borderColor: solid ? "transparent" : k.line2,
        backgroundColor: solid ? k.text : pressed ? k.lift : "transparent",
        opacity: disabled && !busy ? 0.4 : pressed ? 0.85 : 1,
      })}
    >
      <Txt w="600" size={13} color={solid ? k.ink : k.text}>
        {busy ? "…" : label}
      </Txt>
    </Pressable>
  );
}
