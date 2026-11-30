/**
 * A new agent session, one question at a time in a sheet from the bottom
 * (2026-11-30): which agent, which project (searchable), what to call it,
 * whether you trust the folder (Claude asks that before anything, and the
 * laptop answers it for you), then what it should do. Start opens the chat
 * straight away: nothing is left to answer there.
 */
import type { Project } from "@ekatva/protocol";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { agentRoute } from "../ui/agents/route";
import { errorText } from "../ui/errors";
import { Icon } from "../ui/icon";
import { Btn, Sheet, Txt } from "../ui/lac";
import { useApp, useLink, usePoll } from "../ui/state";
import { font, k } from "../ui/theme";

type Agent = "claude" | "codex";
const AGENTS: { value: Agent; label: string; sub: string; glyph: string }[] = [
  { value: "claude", label: "Claude Code", sub: "Anthropic's coding agent", glyph: "C" },
  { value: "codex", label: "Codex", sub: "OpenAI's coding agent", glyph: "X" },
];

type Step = "agent" | "project" | "name" | "trust" | "prompt";

const tilde = (p: string) => p.replace(/^\/home\/[^/]+/, "~");

export default function NewSession() {
  const { session } = useApp();
  const link = useLink();
  const client = link.status === "online" ? session?.link.client : null;
  const projects = usePoll(() => client?.agents.projects.query() ?? null, [client], 60_000);
  const [step, setStep] = useState<Step>("agent");
  const [agent, setAgent] = useState<Agent>("claude");
  const [project, setProject] = useState<Project | null>(null);
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Claude asks whether you trust the folder before anything; Codex doesn't.
  const steps: Step[] =
    agent === "claude"
      ? ["agent", "project", "name", "trust", "prompt"]
      : ["agent", "project", "name", "prompt"];
  const at = steps.indexOf(step);
  const go = (s: Step) => {
    void Haptics.selectionAsync().catch(() => undefined);
    setError(null);
    setStep(s);
  };
  const next = () => {
    const n = steps[at + 1];
    if (n) go(n);
  };
  const back = () => {
    const p = steps[at - 1];
    if (p) go(p);
    else router.back();
  };

  // Case-insensitive, every word in any order, on the name and the path.
  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return (projects.data ?? []).filter((p) => {
      const hay = `${p.name} ${p.path}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [projects.data, query]);

  const start = async () => {
    if (!client || !project) return;
    setBusy(true);
    setError(null);
    const first = prompt.trim();
    await client.agents.start
      .mutate({
        project: project.path,
        prompt: first || null,
        agent,
        // Only a name you gave it is kept: left as the folder's, Claude names it from what you ask.
        name: name.trim() && name.trim() !== project.name ? name.trim() : null,
        trust: agent === "claude",
      })
      .then((s) => {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => undefined,
        );
        // The chat knows what it's called, where, and your first message before the
        // laptop lists the session: nothing flashes on the way there.
        const to = agentRoute(s.id);
        router.replace({
          pathname: to.pathname,
          params: {
            ...to.params,
            fresh: "1",
            title: s.name,
            where: tilde(project.path),
            first,
            agent,
          },
        });
      })
      .catch((e: unknown) => {
        setError(errorText(e));
        setBusy(false);
      });
  };

  const who = AGENTS.find((a) => a.value === agent)?.label ?? "The agent";
  const title = {
    agent: "Which agent?",
    project: "Which project?",
    name: "What to call it?",
    trust: "Trust this folder?",
    prompt: "What should it do?",
  }[step];

  return (
    <Sheet>
      {/* Where you are: back, the steps as dots, how many. */}
      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 14 }}>
        <Pressable
          onPress={back}
          accessibilityRole="button"
          accessibilityLabel={at ? "Back" : "Close"}
          hitSlop={10}
          style={{ width: 60 }}
        >
          <Txt size={15} color={k.brass2}>
            {at ? "Back" : "Close"}
          </Txt>
        </Pressable>
        <View style={{ flex: 1, flexDirection: "row", justifyContent: "center", gap: 6 }}>
          {steps.map((s, i) => (
            <View
              key={s}
              style={{
                width: i === at ? 20 : 7,
                height: 7,
                borderRadius: 4,
                backgroundColor: i <= at ? k.text : k.line2,
              }}
            />
          ))}
        </View>
        <Txt size={12.5} color={k.mute} style={{ width: 60, textAlign: "right" }}>
          {at + 1} of {steps.length}
        </Txt>
      </View>
      <Txt display w="700" size={26} style={{ letterSpacing: -0.5, marginBottom: 14 }}>
        {title}
      </Txt>

      {step === "agent" ? (
        <View style={{ gap: 10 }}>
          {AGENTS.map((o) => (
            <Choice
              key={o.value}
              on={agent === o.value}
              glyph={o.glyph}
              title={o.label}
              sub={o.sub}
              onPress={() => {
                setAgent(o.value);
                go("project");
              }}
            />
          ))}
        </View>
      ) : null}

      {step === "project" ? (
        <View style={{ gap: 10 }}>
          <View style={search}>
            <Icon name="search" size={17} color={k.mute} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search your projects"
              placeholderTextColor={k.mute}
              autoCorrect={false}
              autoCapitalize="none"
              accessibilityLabel="Search your projects"
              style={{ flex: 1, color: k.text, fontFamily: font.body, fontSize: 15, padding: 0 }}
            />
            {query ? (
              <Pressable
                onPress={() => setQuery("")}
                accessibilityLabel="Clear the search"
                hitSlop={8}
              >
                <Icon name="close" size={16} color={k.sub} />
              </Pressable>
            ) : null}
          </View>
          {projects.error ? (
            <Txt size={13.5} color={k.rose}>
              {projects.error}
            </Txt>
          ) : !projects.data ? (
            <Txt size={13.5} color={k.mute}>
              Reading your projects…
            </Txt>
          ) : !shown.length ? (
            <Txt size={13.5} color={k.mute}>
              No project matches “{query}”.
            </Txt>
          ) : (
            shown.slice(0, 40).map((p) => (
              <Choice
                key={p.path}
                on={project?.path === p.path}
                icon="folder"
                title={p.name}
                sub={tilde(p.path)}
                onPress={() => {
                  setProject(p);
                  setName(p.name);
                  go("name");
                }}
              />
            ))
          )}
        </View>
      ) : null}

      {step === "name" ? (
        <View style={{ gap: 12 }}>
          <Txt size={14} color={k.sub} style={{ lineHeight: 20 }}>
            Leave the folder's name and {who} names it from what you ask. A name you type stays: on
            the phone, on the laptop and in its history.
          </Txt>
          <TextInput
            value={name}
            onChangeText={setName}
            autoFocus
            maxLength={30}
            placeholder={project?.name ?? "my-session"}
            placeholderTextColor={k.mute}
            returnKeyType="next"
            onSubmitEditing={next}
            accessibilityLabel="Session name"
            style={field}
          />
          <Btn label="Next" kind="solid" onPress={next} />
        </View>
      ) : null}

      {step === "trust" && project ? (
        <View style={{ gap: 12 }}>
          <View style={card}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={box}>
                <Icon name="folder" size={20} color={k.text} />
              </View>
              <View style={{ flex: 1 }}>
                <Txt w="600" size={15}>
                  {project.name}
                </Txt>
                <Txt size={12.5} color={k.sub}>
                  {tilde(project.path)}
                </Txt>
              </View>
            </View>
            <Txt size={14} color={k.sub} style={{ lineHeight: 21, marginTop: 12 }}>
              {who} will read, edit and run files in this folder. Say yes only for your own code or
              code you trust.
              {/^\/home\/[^/]+\/?$/.test(project.path)
                ? " This is your home folder: Yes lasts for this session only."
                : ""}
            </Txt>
          </View>
          <Btn label="Yes, I trust it" kind="solid" icon="check" onPress={next} />
          <Btn label="Pick another folder" onPress={() => go("project")} />
        </View>
      ) : null}

      {step === "prompt" ? (
        <View style={{ gap: 12 }}>
          <TextInput
            value={prompt}
            onChangeText={setPrompt}
            autoFocus
            multiline
            placeholder="Fix the failing tests in src/api"
            placeholderTextColor={k.mute}
            accessibilityLabel="First message"
            style={[field, { minHeight: 96, maxHeight: 180, textAlignVertical: "top" }]}
          />
          <Txt size={12.5} color={k.mute}>
            Optional: leave it empty to say it in the chat.
          </Txt>
          {error ? (
            <Txt size={13.5} color={k.rose}>
              {error}
            </Txt>
          ) : null}
          <Btn
            label={prompt.trim() ? "Start and open the chat" : "Start"}
            kind="solid"
            icon="play"
            busy={busy}
            disabled={!project || !client}
            onPress={start}
          />
        </View>
      ) : null}
    </Sheet>
  );
}

function Choice({
  on,
  glyph,
  icon,
  title,
  sub,
  onPress,
}: {
  on: boolean;
  glyph?: string;
  icon?: "folder";
  title: string;
  sub: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      accessibilityLabel={`${title}, ${sub}`}
      style={({ pressed }) => [
        card,
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          borderColor: on ? k.text : k.line,
          backgroundColor: pressed || on ? k.lift : "transparent",
        },
      ]}
    >
      <View style={box}>
        {icon ? (
          <Icon name={icon} size={20} color={k.text} />
        ) : (
          <Txt style={{ fontFamily: font.monoSemi, fontSize: 16 }}>{glyph}</Txt>
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt w="600" size={15.5} lines={1}>
          {title}
        </Txt>
        <Txt size={12.5} color={k.sub} lines={1}>
          {sub}
        </Txt>
      </View>
      <Icon name="chev" size={18} color={k.mute} />
    </Pressable>
  );
}

const card = {
  borderWidth: 1,
  borderColor: k.line,
  borderRadius: 22,
  padding: 14,
} as const;
const box = {
  width: 42,
  height: 42,
  borderRadius: 14,
  backgroundColor: k.plum,
  alignItems: "center",
  justifyContent: "center",
} as const;
const field = {
  backgroundColor: k.ink,
  borderWidth: 1,
  borderColor: k.line2,
  borderRadius: 18,
  paddingHorizontal: 14,
  paddingVertical: 13,
  color: k.text,
  fontFamily: font.body,
  fontSize: 15.5,
} as const;
const search = {
  flexDirection: "row",
  alignItems: "center",
  gap: 10,
  borderWidth: 1,
  borderColor: k.line2,
  borderRadius: 99,
  paddingHorizontal: 14,
  paddingVertical: 11,
} as const;
