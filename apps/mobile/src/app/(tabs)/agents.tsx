/**
 * Agents as tiles, like Home (2026-11-30, ~/Documents/mockups/ekatva-agents-grid.html
 * A1 with ~/Documents/mockups/ekatva-usage-tile.html option 1): root requests
 * first, a question as a wide amber tile (answer right there), the Claude
 * account as twin rings, then each session a square, two to a row: working,
 * finished (new until you've looked), idle. A round + above the tab bar
 * starts a new session; it tucks away while you scroll down.
 */

import type { AgentSession } from "@ekatva/protocol";
import { router } from "expo-router";
import { useRef, useState } from "react";
import { View } from "react-native";
import { UsageTile } from "../../ui/agents/accounts";
import { Asks, useNow } from "../../ui/agents/parts";
import { agentRoute } from "../../ui/agents/route";
import { NewSessionButton, QuestionTile, SessionTile } from "../../ui/agents/tiles";
import { errorText } from "../../ui/errors";
import { Icon } from "../../ui/icon";
import { H2, Page, Txt, toast } from "../../ui/lac";
import { rootSub, rootTitle } from "../../ui/root-words";
import { useUnseen } from "../../ui/seen";
import { useApp, useLaptop, useLink, usePoll } from "../../ui/state";
import { k } from "../../ui/theme";

const short = (s: string) => (s.length > 18 ? `${s.slice(0, 16)}…` : s);

export default function Agents() {
  const { session } = useApp();
  const laptop = useLaptop();
  const link = useLink();
  const client = link.status === "online" ? session?.link.client : null;
  const { data, error } = usePoll(() => client?.agents.list.query() ?? null, [client], 2000, {
    key: "agents.list",
  });
  // Root requests: only when this phone may answer them (else quietly nothing).
  const roots = usePoll(
    () => client?.root.pending.query().catch(() => []) ?? null,
    [client],
    2000,
    { key: "root.pending" },
  );
  const now = useNow();
  // Claude accounts (vesha): quietly nothing when not granted or not installed.
  const accounts = usePoll(
    () => client?.accounts.get.query({ fresh: false }).catch(() => null) ?? null,
    [client],
    60_000,
    { key: "accounts.get" },
  );
  const [switching, setSwitching] = useState(false);
  const switchTo = (name: string) => {
    if (!client) return;
    setSwitching(true);
    client.accounts.use
      .mutate({ name })
      .then(
        () => {
          toast(`Claude now uses ${name}`);
          accounts.reload();
        },
        (e: unknown) => toast(errorText(e)),
      )
      .finally(() => setSwitching(false));
  };
  const list = data ?? [];
  const unseen = useUnseen(session?.platform.kv ?? null);
  const asks = list.filter((a) => a.question);
  const working = list.filter((a) => !a.question && a.state === "working");
  const done = list
    .filter((a) => !a.question && a.state === "done")
    .sort((x, y) => Number(unseen(y)) - Number(unseen(x)) || y.since - x.since);
  const idle = list.filter((a) => !a.question && a.state === "idle");
  const open = (a: AgentSession) => router.push(agentRoute(a.id));

  const answer = (a: AgentSession, key: string, label: string) => {
    if (!client || !a.question) return;
    client.agents.answer.mutate({ id: a.id, option: key, questionHash: a.question.hash }).then(
      () => toast(`Answered: ${short(label)}`),
      (e: unknown) => toast(errorText(e)),
    );
  };

  // The + tucks away while you scroll down, and comes back when you scroll up.
  const [tucked, setTucked] = useState(false);
  const lastY = useRef(0);
  const onScroll = (y: number) => {
    const down = y > lastY.current + 4 && y > 40;
    const up = y < lastY.current - 4 || y <= 40;
    lastY.current = y;
    if (down && !tucked) setTucked(true);
    else if (up && tucked) setTucked(false);
  };

  const sessions = [...working, ...done, ...idle];
  const pairs: AgentSession[][] = [];
  for (let i = 0; i < sessions.length; i += 2) pairs.push(sessions.slice(i, i + 2));

  return (
    <Page
      title="Agents"
      right={
        list.length ? (
          <Txt size={13} color={k.sub}>
            {list.length === 1 ? "1 session" : `${list.length} sessions`}
          </Txt>
        ) : undefined
      }
      onScroll={onScroll}
      over={
        client ? (
          <NewSessionButton hidden={tucked} onPress={() => router.push("/new-session")} />
        ) : null
      }
    >
      {!client ? (
        <Quiet
          icon="offline"
          title="Not connected"
          detail="Agents show up when the phone reaches the laptop."
        />
      ) : null}
      {error ? (
        <Txt size={13.5} color={k.rose} style={{ marginBottom: 10 }}>
          {error}
        </Txt>
      ) : null}

      {(roots.data ?? []).map((r) => (
        <Asks
          key={r.id}
          tone="rose"
          title={rootTitle(r)}
          sub={rootSub(r, now, laptop?.name ?? "the laptop")}
          action={r.state === "running" ? "Watch" : "Review"}
          onPress={() => router.push({ pathname: "/root/[id]", params: { id: r.id } })}
          style={{ marginBottom: 10 }}
        />
      ))}

      {asks.map((a) => (
        <QuestionTile
          key={a.id}
          a={a}
          onOpen={() => open(a)}
          onAnswer={(key, label) => answer(a, key, label)}
        />
      ))}

      {accounts.data ? (
        <UsageTile s={accounts.data} now={now} onUse={switchTo} busy={switching} />
      ) : null}

      {pairs.length ? (
        <>
          {asks.length || accounts.data ? <H2 style={{ marginTop: 6 }}>Sessions</H2> : null}
          <View style={{ gap: 10 }}>
            {pairs.map((p) => (
              <View key={p.map((a) => a.id).join("+")} style={{ flexDirection: "row", gap: 10 }}>
                {p.map((a) => (
                  <SessionTile key={a.id} a={a} fresh={unseen(a)} onPress={() => open(a)} />
                ))}
                {p.length === 1 ? <View style={{ flex: 1 }} /> : null}
              </View>
            ))}
          </View>
        </>
      ) : null}

      {client && data && !list.length ? (
        <Quiet
          icon="agents"
          title="No agent sessions"
          detail="Claude Code, Codex, Aider or Gemini running in tmux show up here. Tap + to start one."
        />
      ) : null}
    </Page>
  );
}

function Quiet({
  icon,
  title,
  detail,
}: {
  icon: "offline" | "agents";
  title: string;
  detail: string;
}) {
  return (
    <View style={{ alignItems: "center", gap: 10, paddingVertical: 48, paddingHorizontal: 24 }}>
      <Icon name={icon} size={36} color={k.mute} />
      <Txt display w="600" size={19}>
        {title}
      </Txt>
      <Txt size={14} color={k.sub} align="center" style={{ lineHeight: 20 }}>
        {detail}
      </Txt>
    </View>
  );
}
