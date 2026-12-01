import type { RootRequest } from "@ekatva/protocol";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { LaptopPasswords } from "../../core/vault";
import { vaultBox } from "../../platform";
import { errorText } from "../../ui/errors";
import { Icon, type IconName } from "../../ui/icon";
import { Btn, Glyph, Sheet, Toggle, Txt, toast } from "../../ui/lac";
import { Outcome } from "../../ui/root-outcome";
import { useApp, useLaptop, useLink, usePoll, useWatch, watchOf } from "../../ui/state";
import { font, k } from "../../ui/theme";

/** dvarapala's limits (dialog.py): open 10 minutes, 3 wrong passwords. */
const EXPIRES_MS = 10 * 60_000;
const ATTEMPTS = 3;

const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * A request from dvarapala (an agent's commands) or pramana (an app wanting
 * admin rights), open on the laptop's window and here at once: the first
 * answer to reach the window wins
 * (~/Documents/mockups/ekatva-dvarapala-screens.html).
 *
 * The commands come in two groups, as root (from /, needs the laptop's
 * password) and as you (in their folder, a tap). Approving root sends the
 * laptop's password, kept behind the fingerprint (the same one Unlock keeps;
 * a refused one is forgotten at once and never tried again) or typed;
 * approving only commands as you asks for the fingerprint too. The window
 * checks it with sudo and runs only what's ticked, as if typed there; ekatva
 * never runs anything as root. While someone answers on the laptop, this
 * screen locks and says so. Once answered (here or there) it closes: the run
 * goes on in the background, and its end comes as a notification.
 */
export default function Root() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, confirm } = useApp();
  const laptop = useLaptop();
  const link = useLink();
  const client = link.status === "online" ? session?.link.client : null;
  const pending = useWatch(
    "root.pending",
    () => client?.root.pending.query() ?? null,
    watchOf(client?.root.watch.subscribe),
    [client],
  );
  const r = pending.data?.find((x) => x.id === id);
  // Remember the request, to find its outcome once it's gone.
  const [seen, setSeen] = useState<RootRequest | null>(null);
  useEffect(() => {
    if (r) setSeen(r);
  }, [r]);
  const ended = pending.data != null && !r;
  const history = usePoll(
    () => (ended ? (client?.root.history.query() ?? null) : null),
    [client, ended],
    2500,
  );
  const outcome = history.data?.find((h) => h.id === seen?.ref) ?? null;

  const [off, setOff] = useState<Set<number>>(new Set());
  // "saved": the fingerprint sends the kept password; "type": typed here.
  const [mode, setMode] = useState<"saved" | "type">(vaultBox ? "saved" : "type");
  const [password, setPassword] = useState("");
  /** The secrets it asks for, as typed here (S1), and which are shown. */
  const [secrets, setSecrets] = useState<string[]>([]);
  const [shown, setShown] = useState<Set<number>>(new Set());
  const askedCount = r?.secrets?.length ?? 0;
  useEffect(() => {
    setSecrets((now) =>
      now.length === askedCount ? now : Array.from({ length: askedCount }, () => ""),
    );
  }, [askedCount]);
  const [keep, setKeep] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  /** What this phone sent last: the saved password, or a typed one to keep if it works. */
  const sent = useRef<{ saved: boolean; typed: string | null } | null>(null);

  // The window's verdict on our answer: a wrong saved password is forgotten
  // for good; a right typed one is kept (when asked to).
  useEffect(() => {
    const s = sent.current;
    if (!r || !s || !laptop) return;
    if (r.state === "wrong" && r.by === "phone") {
      sent.current = null;
      if (s.saved && vaultBox) {
        void LaptopPasswords.set(vaultBox, laptop.key, null).catch(() => undefined);
        setError(
          `${laptop.name} refused the saved password, so it's forgotten. Type it (attempt ${r.attempts} of ${ATTEMPTS}).`,
        );
        setMode("type");
      } else
        setError(`That's not ${laptop.name}'s password · attempt ${r.attempts} of ${ATTEMPTS}`);
    } else if (r.state === "running" && r.by === "phone") {
      sent.current = null;
      if (s.typed && keep && vaultBox)
        void LaptopPasswords.set(vaultBox, laptop.key, s.typed).catch(() => undefined);
    }
  }, [r?.state, r?.attempts, r?.by, laptop, keep, r]);

  const name = laptop?.name ?? "the laptop";

  // Waiting for the laptop's verdict on our answer: ask it directly, every
  // 1.5 s, rather than trusting the push alone (2026-12-01: the fingerprint
  // prompt took the app out of front, the push was dropped, and a run that
  // took 3 ms ended unseen: the sheet stayed on "Checking…").
  const waitingForVerdict = (r?.state === "checking" && r.by === "phone") || busy;
  // (In a ref: reload is new each render, and the countdown renders every second.)
  const reload = useRef(pending.reload);
  useEffect(() => {
    reload.current = pending.reload;
  });
  useEffect(() => {
    if (!waitingForVerdict) return;
    const t = setInterval(() => reload.current(), 1500);
    return () => clearInterval(t);
  }, [waitingForVerdict]);

  // Answered (here or on the laptop) or ended: the sheet goes at once
  // (2026-12-01, the user's choice). The commands run on in the background;
  // how they went comes as a notification, and stays in the requests you've
  // answered. A wrong password keeps it, to type again.
  const closed = useRef(false);
  useEffect(() => {
    if (closed.current || !seen) return;
    const running = r?.state === "running";
    if (!running && !ended) return;
    closed.current = true;
    if (running)
      toast(r?.by === "laptop" ? `Answered on ${name}` : `Approved · running on ${name}`);
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }, [r?.state, r?.by, ended, seen, name]);

  if (ended)
    return (
      <Sheet>
        {outcome ? (
          <Outcome h={outcome} />
        ) : (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Glyph name="spin" color={k.mute} size={42} radius={13} />
            <Txt size={15} color={k.sub} style={{ flex: 1, lineHeight: 21 }}>
              {seen
                ? "It ended. Reading how from the laptop…"
                : "This request has been answered, or it ran out of time."}
            </Txt>
          </View>
        )}
        <Btn label="Requests you've answered" onPress={() => router.replace("/history")} />
      </Sheet>
    );

  if (!r)
    return (
      <Sheet>
        <Txt size={15} color={k.sub}>
          {pending.error ?? "Loading…"}
        </Txt>
      </Sheet>
    );

  const polkit = r.via === "polkit";
  const ticked = r.commands.map((_, i) => i).filter((i) => !off.has(i));
  const rootTicked = polkit || ticked.some((i) => r.commands[i]?.as !== "user");
  const rootCount = r.commands.filter((c) => c.as !== "user").length;
  const anyRoot = polkit || rootCount > 0;
  // Open for an answer here: nobody's answering, or a password was wrong.
  const open = r.state === "waiting" || r.state === "wrong";
  const left = r.at + EXPIRES_MS - now;

  const respond = async (approve: boolean, pw: string | null) => {
    if (!client) return;
    setBusy(true);
    setError(null);
    // The secrets go with a yes only (to dvarapala's checked window, never logged).
    const given = approve && r.secrets?.length ? secrets.slice(0, r.secrets.length) : null;
    try {
      await client.root.respond.mutate({
        id: r.id,
        approve,
        password: pw,
        allow: ticked,
        secrets: given,
      });
      if (given) setSecrets([]);
    } catch (e) {
      setError(errorText(e));
      sent.current = null;
    }
    setBusy(false);
  };

  const run = async () => {
    if (!rootTicked) {
      // Commands as you, or only secrets: no password, but still the
      // fingerprint (they run with all your rights; a secret is yours).
      const saving = r.secrets?.length ?? 0;
      const ask = !ticked.length
        ? `Save ${saving === 1 ? `your ${r.secrets?.[0]?.what}` : `${saving} secrets`} on ${name}?`
        : `Run ${ticked.length === 1 ? "this command" : `${ticked.length} commands`} as you${saving ? " and save the secrets" : ""}?`;
      if (!(await confirm(ask))) return;
      sent.current = { saved: false, typed: null };
      return respond(true, null);
    }
    if (mode === "saved" && vaultBox && laptop) {
      let saved: string | null = null;
      try {
        saved = await LaptopPasswords.get(vaultBox, laptop.key);
      } catch {
        return; // backed out of the fingerprint
      }
      if (!saved) {
        setMode("type");
        setError(`No password kept for ${name} yet: type it once.`);
        return;
      }
      sent.current = { saved: true, typed: null };
      await respond(true, saved);
      saved = null;
      return;
    }
    if (!password) return;
    sent.current = { saved: false, typed: password };
    const pw = password;
    setPassword("");
    await respond(true, pw);
  };

  const asked = r.secrets ?? [];
  const secretsFilled = asked.every((_, i) => !!secrets[i]);
  const touches = touchesOf(r.commands.filter((_, i) => !off.has(i)).map((c) => c.cmd));
  const n = ticked.length;
  const what = polkit
    ? "admin rights"
    : rootCount
      ? "root"
      : asked.length && !r.commands.length
        ? asked.length === 1
          ? "a secret"
          : "secrets"
        : "commands as you";
  const glyph: { icon: IconName; color: string } = anyRoot
    ? { icon: "shield", color: k.rose }
    : asked.length
      ? { icon: "key", color: k.amber }
      : { icon: "term", color: k.steel };
  const approveLabel =
    asked.length && !n ? `Save on ${name}` : asked.length ? "Save and approve" : `Approve ${n}`;

  return (
    <Sheet>
      {/* R2: who and what in one line, the reason under it, the time on the right. */}
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, marginBottom: 8 }}>
        <Glyph name={glyph.icon} color={glyph.color} size={42} radius={13} />
        <View style={{ flex: 1 }}>
          <Txt display w="700" size={19} style={{ letterSpacing: -0.3, marginTop: 1 }} lines={2}>
            {r.requester} · {what} on {name}
          </Txt>
          {r.reason ? (
            <Txt size={13.5} color={k.sub} style={{ marginTop: 3, lineHeight: 19 }}>
              {r.reason}
            </Txt>
          ) : null}
        </View>
        {open || r.state === "checking" ? (
          <Txt size={12.5} color={left < 60_000 ? k.rose : k.sub} style={{ marginTop: 4 }}>
            {clock(left)}
          </Txt>
        ) : null}
      </View>

      {touches.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 4 }}>
          {touches.map((t) => (
            <View
              key={t.label}
              style={{
                borderWidth: 1,
                borderColor: t.risky ? `${k.rose}66` : `${k.amber}66`,
                borderRadius: 99,
                paddingHorizontal: 10,
                paddingVertical: 4,
              }}
            >
              <Txt size={11.5} color={t.risky ? k.rose : k.amber}>
                {t.label}
              </Txt>
            </View>
          ))}
        </View>
      ) : null}

      <State r={r} name={name} />

      {/* S1: each secret it asks for: what, why, where it goes, typed here. */}
      {asked.map((sec, i) => (
        <View
          key={`${sec.path}\u0000${sec.what}`}
          style={{
            borderWidth: 1,
            borderColor: `${k.amber}59`,
            borderRadius: 16,
            padding: 13,
            marginTop: 8,
            gap: 6,
          }}
        >
          <Txt w="600" size={14.5}>
            {sec.what}
          </Txt>
          {sec.why ? (
            <Txt size={12.5} color={k.sub} style={{ lineHeight: 18 }}>
              {sec.why}
            </Txt>
          ) : null}
          <Txt size={11.5} color={k.mute}>
            Saved to{" "}
            <Txt mono size={11.5} color={k.sub}>
              {sec.path}
            </Txt>
            , readable only by you; {r.requester} never sees it
          </Txt>
          {open ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                borderWidth: 1,
                borderColor: k.line2,
                borderRadius: 14,
                paddingHorizontal: 14,
                height: 48,
                marginTop: 2,
              }}
            >
              <Icon name="key" size={17} color={k.amber} />
              <TextInput
                value={secrets[i] ?? ""}
                onChangeText={(v) => setSecrets((all) => all.map((x, j) => (j === i ? v : x)))}
                secureTextEntry={!shown.has(i)}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="Type or paste it"
                placeholderTextColor={k.mute}
                accessibilityLabel={sec.what}
                style={{ flex: 1, color: k.text, fontFamily: font.body, fontSize: 15, padding: 0 }}
              />
              <Pressable
                onPress={() => {
                  const next = new Set(shown);
                  if (next.has(i)) next.delete(i);
                  else next.add(i);
                  setShown(next);
                }}
                accessibilityRole="button"
                accessibilityLabel={shown.has(i) ? "Hide it" : "Show it"}
                hitSlop={8}
              >
                <Icon name={shown.has(i) ? "eyeOff" : "eye"} size={18} color={k.sub} />
              </Pressable>
            </View>
          ) : null}
        </View>
      ))}

      {(["root", "user"] as const).map((as) => {
        const list = r.commands.map((c, i) => ({ c, i })).filter(({ c }) => c.as === as);
        if (!list.length) return null;
        return (
          <View key={as}>
            <Txt
              size={11}
              w="600"
              color={as === "root" ? k.rose : k.steel}
              style={{ letterSpacing: 0.8, marginTop: 12, marginBottom: 2, marginLeft: 2 }}
            >
              {as === "root" ? (polkit ? "ADMIN RIGHTS" : "AS ROOT · RUN FROM /") : "AS YOU"}
            </Txt>
            {list.map(({ c, i }) => {
              const res = r.results[i];
              // Once answered, the ticks shown are what runs (whoever answered).
              const on = r.state === "running" ? res?.state !== "skipped" : !off.has(i);
              return (
                <View
                  key={`${i}\u0000${c.cmd}`}
                  style={{
                    flexDirection: "row",
                    alignItems: "flex-start",
                    gap: 12,
                    borderWidth: 1,
                    borderColor: as === "root" ? `${k.rose}59` : k.line,
                    borderRadius: 16,
                    paddingVertical: 11,
                    paddingHorizontal: 13,
                    marginTop: 7,
                    opacity: on ? 1 : 0.5,
                  }}
                >
                  <Toggle
                    on={on}
                    disabled={!open || busy}
                    onChange={(v) => {
                      const next = new Set(off);
                      if (v) next.delete(i);
                      else next.add(i);
                      setOff(next);
                    }}
                    label={`Run: ${c.why || c.cmd}`}
                  />
                  <View style={{ flex: 1 }}>
                    <Txt w="600" size={14}>
                      {c.why || "No reason given"}
                    </Txt>
                    <Txt
                      mono
                      size={12}
                      color={as === "root" ? k.rose : k.text}
                      style={{ marginTop: 4, lineHeight: 17 }}
                    >
                      {c.cmd}
                    </Txt>
                    {c.cwd ? (
                      <Txt size={11.5} color={k.mute} style={{ marginTop: 3 }}>
                        in {c.cwd}
                      </Txt>
                    ) : null}
                  </View>
                  {res ? <Mark state={res.state} exit={res.exit} /> : null}
                </View>
              );
            })}
          </View>
        );
      })}

      {open ? (
        <>
          {rootTicked && mode === "type" ? (
            <>
              <Txt size={13} color={k.sub} style={{ marginTop: 14 }}>
                {name}'s password (your sudo password there)
              </Txt>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  borderWidth: 1,
                  borderColor: r.state === "wrong" ? `${k.rose}99` : k.line2,
                  borderRadius: 14,
                  paddingHorizontal: 14,
                  height: 50,
                  marginTop: 8,
                }}
              >
                <Icon name="lock" color={k.text} />
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  onSubmitEditing={() => void run()}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="sudo password"
                  placeholderTextColor={k.mute}
                  accessibilityLabel={`${name}'s sudo password`}
                  style={{
                    flex: 1,
                    color: k.text,
                    fontFamily: font.body,
                    fontSize: 16,
                    padding: 0,
                    letterSpacing: password ? 3 : 0,
                  }}
                />
              </View>
              {vaultBox ? (
                <View
                  style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12 }}
                >
                  <Toggle on={keep} onChange={setKeep} label="Keep it behind the fingerprint" />
                  <Txt size={13.5} style={{ flex: 1 }}>
                    Keep it on this phone, behind your fingerprint
                  </Txt>
                </View>
              ) : null}
            </>
          ) : null}
          {r.state === "wrong" && !error ? (
            <Txt size={13} color={k.rose} style={{ marginTop: 8 }}>
              Wrong password{r.by === "laptop" ? ` typed on ${name}` : ""} · attempt {r.attempts} of{" "}
              {ATTEMPTS}
            </Txt>
          ) : null}
          {error ? (
            <Txt size={13} color={k.rose} style={{ marginTop: 8, lineHeight: 19 }}>
              {error}
            </Txt>
          ) : null}
          {/* R2: Deny | Approve N, side by side; what the fingerprint does under them. */}
          <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
            <Btn
              label="Deny"
              kind="deny"
              onPress={() => void respond(false, null)}
              disabled={busy || !client}
              style={{ flex: 1, marginTop: 0 }}
            />
            <Btn
              label={approveLabel}
              kind="go"
              onPress={() => void run()}
              disabled={
                (!n && !asked.length) ||
                !secretsFilled ||
                !client ||
                (rootTicked && mode === "type" && !password)
              }
              busy={busy}
              style={{ flex: 1.6, marginTop: 0 }}
            />
          </View>
          {rootTicked && mode === "saved" ? (
            <Pressable onPress={() => setMode("type")} accessibilityRole="button" hitSlop={6}>
              <Txt size={12.5} color={k.sub} align="center" style={{ marginTop: 10 }}>
                Your fingerprint sends {name}'s kept password ·{" "}
                <Txt size={12.5} color={k.brass2}>
                  type it instead
                </Txt>
              </Txt>
            </Pressable>
          ) : null}
        </>
      ) : r.state === "checking" && r.by === "phone" ? (
        <Txt size={13} color={k.amber} style={{ marginTop: 14 }}>
          Checking the password on {name}…
        </Txt>
      ) : null}
    </Sheet>
  );
}

/**
 * What the commands touch, read from them (R2's chips): red for what can't
 * be taken back (removing files, disks, users and permissions), amber for the
 * rest worth knowing (packages, network, services, system files).
 */
export function touchesOf(cmds: string[]): { label: string; risky: boolean }[] {
  const all = cmds.join("\n");
  const has = (re: RegExp) => re.test(all);
  const out: { label: string; risky: boolean }[] = [];
  if (has(/\b(rm|rmdir|shred|unlink)\b|\bfind\b[^\n]*-delete/))
    out.push({ label: "removes files", risky: true });
  if (has(/\b(mkfs\S*|dd|fdisk|parted|wipefs|mount|umount|cryptsetup)\b/))
    out.push({ label: "disks", risky: true });
  if (has(/\b(chmod|chown|chgrp|useradd|usermod|userdel|passwd|visudo|setfacl)\b|sudoers/))
    out.push({ label: "users & permissions", risky: true });
  if (
    has(
      /\b(pacman|yay|paru|apt|apt-get|dnf|zypper|pip|pipx|npm|pnpm|cargo|flatpak|snap)\b[^\n]*\b(-S|install|add|-U|update|upgrade)\b/,
    )
  )
    out.push({ label: "installs packages", risky: false });
  if (has(/\b(pacman|yay|apt|apt-get|dnf)\b[^\n]*(-R|remove|purge|uninstall)/))
    out.push({ label: "removes packages", risky: true });
  if (has(/\b(curl|wget|git (clone|pull|fetch)|ssh|scp|rsync)\b|pacman -S\w*y/))
    out.push({ label: "network", risky: false });
  if (has(/\b(systemctl|service|journalctl --vacuum)\b/))
    out.push({ label: "services", risky: false });
  if (has(/(\s|>|tee\s+)\/(etc|usr|boot|var\/lib)\//))
    out.push({ label: "system files", risky: false });
  return out;
}

/** Where it stands, when someone answered (here or on the laptop). */
function State({ r, name }: { r: RootRequest; name: string }) {
  const card = (color: string, title: string, sub: string, icon: IconName) => (
    <View
      style={{
        flexDirection: "row",
        gap: 10,
        alignItems: "center",
        borderWidth: 1,
        borderColor: `${color}8c`,
        borderRadius: 16,
        padding: 12,
        marginTop: 4,
      }}
    >
      <Icon name={icon} size={20} color={color} />
      <View style={{ flex: 1 }}>
        <Txt w="600" size={14}>
          {title}
        </Txt>
        <Txt size={12.5} color={k.sub} style={{ marginTop: 2 }}>
          {sub}
        </Txt>
      </View>
    </View>
  );
  if (r.state === "checking" && r.by === "laptop")
    return card(
      k.amber,
      `Being answered on ${name}`,
      "Checking the password typed there…",
      "laptop",
    );
  if (r.state === "running") {
    const done = r.results.filter((x) => x.state === "ok" || x.state === "failed").length;
    const all = r.results.filter((x) => x.state !== "skipped").length;
    const failed = r.results.some((x) => x.state === "failed");
    return card(
      failed ? k.rose : k.sage,
      r.by === "laptop" ? `Answered on ${name}` : `You answered · running on ${name}`,
      failed ? "A command failed; the rest are skipped" : `${done} of ${all} done`,
      r.by === "laptop" ? "laptop" : "check",
    );
  }
  if (r.state === "waiting")
    return (
      <Txt size={12.5} color={k.sub} style={{ marginBottom: 2 }}>
        Also open on {name}. The first answer counts.
      </Txt>
    );
  return null;
}

function Mark({ state, exit }: { state: string; exit: number | null }) {
  if (state === "running") return <Glyph name="spin" color={k.sage} size={22} radius={11} />;
  const [text, color] =
    state === "ok"
      ? ["✓ 0", k.sage]
      : state === "failed"
        ? [`✕ ${exit ?? ""}`, k.rose]
        : state === "skipped"
          ? ["skipped", k.mute]
          : ["○", k.mute];
  return (
    <Txt size={12} w="600" color={color} style={{ alignSelf: "center" }}>
      {text}
    </Txt>
  );
}
