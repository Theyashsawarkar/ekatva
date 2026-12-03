/**
 * Apps, a tab of its own (2026-12-01, the user's pick: A1 in
 * ~/Documents/mockups/ekatva-settings-apps.html). Everything app-shaped:
 *
 * - waiting for you: an app on this phone asking to link (Allow needs your
 *   fingerprint; Refuse, or leave it for later),
 * - linked: the Vayu apps that talk through ekatva, as tiles; tap one to
 *   choose whether the laptop may reach it, or to unlink it,
 * - new from your agents: builds on the laptop's shelf, to install,
 * - installed from the laptop: open, uninstall, forget,
 * - then the refused ones, the laptop's own apps, and the links between apps.
 *
 * One search (any words, any order, any case) and one sort cover them all.
 * Your answer to an app is tied to how it's signed, so a different app under
 * the same name never gets in.
 */
import type { AppInfo, AppRoute } from "@ekatva/protocol";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import type { AppRequest, Approval } from "../../core/apps";
import { AppLogo } from "../../ui/app-logo";
import { shortCert } from "../../ui/app-requests";
import { errorText } from "../../ui/errors";
import { Dropdown } from "../../ui/history/tools";
import { Icon } from "../../ui/icon";
import { InstalledApps, matches, SORTS, type Sort } from "../../ui/installed-apps";
import { Installs } from "../../ui/installs";
import { H2, Item, List, Overlay, Page, Pill, Sheet, Toggle, Txt, toast } from "../../ui/lac";
import { useApp, useLink } from "../../ui/state";
import { font, k } from "../../ui/theme";

export default function Apps() {
  const { session, confirm } = useApp();
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [waiting, setWaiting] = useState<AppRequest[]>([]);
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [routes, setRoutes] = useState<AppRoute[]>([]);
  const [laptopApps, setLaptopApps] = useState<AppInfo[]>([]);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("newest");
  const [open, setOpen] = useState<Approval | null>(null);
  /** Whether the laptop may reach the app open in the sheet: read when it opens, kept here. */
  const [reach, setReach] = useState(false);
  const manage = (a: Approval) => {
    setReach(session?.apps.reachable(a.id) ?? false);
    setOpen(a);
  };
  const [builds, setBuilds] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const link = useLink();
  const client = link.status === "online" ? session?.link.client : null;

  useEffect(() => {
    setLaptopApps([]);
    client?.apps.list
      .query()
      .then(setLaptopApps)
      .catch(() => setLaptopApps([]));
  }, [client]);
  const read = useCallback(async () => {
    if (!session) return;
    setRoutes(session.apps.allowedRoutes());
    setWaiting(session.apps.waiting());
    setApprovals(await session.apps.approvals());
    setOnline(
      new Set(
        session.apps.hub
          .apps()
          .filter((a) => a.online)
          .map((a) => a.manifest.id),
      ),
    );
  }, [session]);
  useEffect(() => {
    if (!session) return;
    void read();
    return session.apps.onChange(() => void read());
  }, [session, read]);

  const byName = (a: { name: string }, b: { name: string }) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  /** The chosen sort, by name, then the package (or the name): the same order every time. */
  const sortNames = <T extends { name: string; package?: string; at?: number }>(l: T[]) =>
    [...l].sort(
      (a, b) =>
        (sort === "name-desc"
          ? byName(b, a)
          : sort === "newest"
            ? (b.at ?? 0) - (a.at ?? 0)
            : sort === "oldest"
              ? (a.at ?? 0) - (b.at ?? 0)
              : byName(a, b)) ||
        byName(a, b) ||
        (a.package ?? "").localeCompare(b.package ?? ""),
    );
  const linked = sortNames(
    approvals.filter((a) => a.state === "allowed" && matches(query, `${a.name} ${a.package}`)),
  );
  const refused = sortNames(
    approvals.filter((a) => a.state === "denied" && matches(query, `${a.name} ${a.package}`)),
  );
  const asks = waiting
    .filter((w) => matches(query, `${w.manifest.name} ${w.package}`))
    .sort(
      (a, b) =>
        (sort === "oldest" ? a.at - b.at : b.at - a.at) || a.package.localeCompare(b.package),
    );
  const onLaptop = sortNames(laptopApps.filter((a) => matches(query, a.name)));
  const links = routes
    .filter((r) => matches(query, `${r.caller} ${r.to}`))
    .sort(
      (a, b) =>
        (sort === "name-desc"
          ? b.caller.localeCompare(a.caller)
          : a.caller.localeCompare(b.caller)) || a.to.localeCompare(b.to),
    );
  const shownHere = asks.length + linked.length + refused.length + onLaptop.length + links.length;

  const decide = async (r: AppRequest, allow: boolean) => {
    if (!session || busy) return;
    setBusy(r.package);
    // No try/finally (the React Compiler leaves a component with one alone).
    // (No conditionals inside the try: the compiler can't take them there yet.)
    const go = !allow || (await confirm(`Let ${r.manifest.name} use ekatva`));
    const said = allow ? `${r.manifest.name} can use ekatva` : `${r.manifest.name} wasn't allowed`;
    if (go) {
      try {
        await session.apps.decide(r.package, allow);
        toast(said);
      } catch (e) {
        toast(errorText(e));
      }
    }
    setBusy(null);
  };
  const unlink = async (a: Approval) => {
    if (!session) return;
    await session.apps.revoke(a.package);
    setOpen(null);
    // A refused one taken off the list may ask again; a linked one is cut off.
    toast(a.state === "denied" ? `${a.name} may ask again` : `${a.name} can't use ekatva any more`);
  };

  return (
    <Page title="Apps">
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <View style={s.search}>
            <Icon name="search" size={17} color={k.mute} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search apps"
              placeholderTextColor={k.mute}
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Search apps by name or package"
              style={{ flex: 1, color: k.text, fontFamily: font.body, fontSize: 15, padding: 0 }}
            />
            {query ? (
              <Pressable
                onPress={() => setQuery("")}
                accessibilityLabel="Clear the search"
                hitSlop={8}
              >
                <Icon name="close" size={15} color={k.sub} />
              </Pressable>
            ) : null}
          </View>
        </View>
        <Dropdown
          what="Sort"
          value={sort}
          onChange={setSort}
          options={SORTS.map((o) => ({ value: o.value, label: o.label }))}
        />
      </View>

      <Installs />

      {asks.map((r) => (
        <View key={r.package} style={s.ask}>
          <AppLogo name={r.manifest.name} pkg={r.package} tint={k.amber} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt w="600" size={14.5} lines={1}>
              {r.manifest.name} wants to link
            </Txt>
            <Txt mono size={11.5} color={k.sub} lines={1}>
              signed {shortCert(r.cert)}
            </Txt>
          </View>
          <Pill label="Refuse" tone="ghost" onPress={() => void decide(r, false)} />
          <Pill
            label={busy === r.package ? "…" : "Allow"}
            tone="amber"
            onPress={() => void decide(r, true)}
          />
        </View>
      ))}

      <H2>Linked</H2>
      {linked.length ? (
        <View style={s.tiles}>
          {linked.map((a) => {
            const up = online.has(a.id);
            return (
              <Pressable
                key={a.package}
                onPress={() => manage(a)}
                accessibilityRole="button"
                accessibilityLabel={`${a.name}, ${up ? "connected now" : "not open"}. Manage`}
                style={({ pressed }) => [s.tile, pressed ? { backgroundColor: k.plum } : null]}
              >
                <View>
                  <AppLogo name={a.name} pkg={a.package} size={48} />
                  <View style={[s.up, { backgroundColor: up ? k.sage : k.mute }]} />
                </View>
                <Txt w="600" size={13.5} lines={1}>
                  {a.name}
                </Txt>
                <Txt size={11.5} color={up ? k.sage : k.mute} lines={1}>
                  {up ? "connected" : "not open"}
                </Txt>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <Txt size={13.5} color={k.mute} style={{ marginBottom: 4 }}>
          {query
            ? `No linked app matches “${query}”.`
            : "None yet. In an app's settings, tap “Link with ekatva”."}
        </Txt>
      )}

      <View style={{ marginTop: 18 }}>
        <InstalledApps query={query} sort={sort} onCount={setBuilds} />
      </View>

      {refused.length ? (
        <>
          <H2>Not allowed</H2>
          <List>
            {refused.map((a) => (
              <Item
                key={a.package}
                glyph="apps"
                glyphColor={k.mute}
                title={a.name}
                sub="Remove this to let it link again"
                right={<Pill label="Remove" onPress={() => void unlink(a)} />}
              />
            ))}
          </List>
        </>
      ) : null}
      {onLaptop.length ? (
        <>
          <H2>On the laptop</H2>
          <List>
            {onLaptop.map((a) => (
              <Item
                key={a.id}
                glyph={<AppLogo name={a.name} png={a.icon ?? null} size={40} />}
                title={a.name}
                sub={a.granted ? (a.online ? "Running" : "Not running") : "Not for this phone"}
              />
            ))}
          </List>
        </>
      ) : null}
      {links.length ? (
        <>
          <H2>Allowed to use another app</H2>
          <List>
            {links.map((r) => (
              <Item
                key={`${r.caller} ${r.to}`}
                glyph="apps"
                glyphColor={k.mute}
                title={`${r.caller} → ${r.to.split(":")[1]}`}
                sub={r.to.startsWith("laptop:") ? "On the laptop" : "On this phone"}
                right={
                  <Pill
                    label="Remove"
                    onPress={() => void session?.apps.removeRoute(r.caller, r.to)}
                  />
                }
              />
            ))}
          </List>
        </>
      ) : null}
      {query && !shownHere && !builds ? (
        <Txt size={14} color={k.mute} align="center" style={{ marginTop: 18 }}>
          Nothing matches “{query}”.
        </Txt>
      ) : null}

      {open ? (
        <Overlay onClose={() => setOpen(null)}>
          <Sheet title={open.name} onClose={() => setOpen(null)}>
            <Txt mono size={12} color={k.sub} style={{ marginBottom: 14 }}>
              {open.package} · signed {shortCert(open.cert)}
            </Txt>
            <List>
              <Item
                title="Your laptop may reach it"
                sub="Off: only this phone talks to it"
                right={
                  <Toggle
                    on={reach}
                    onChange={(on) => {
                      setReach(on);
                      void session?.apps.setReachable(open.id, on).catch((e: unknown) => {
                        setReach(!on);
                        toast(errorText(e));
                      });
                    }}
                    label={`Your laptop may reach ${open.name}`}
                  />
                }
              />
              <Item
                glyph="unlink"
                glyphColor={k.rose}
                title={`Unlink ${open.name}`}
                titleColor={k.rose}
                sub="It can't use ekatva until it asks again"
                onPress={() => void unlink(open)}
              />
            </List>
          </Sheet>
        </Overlay>
      ) : null}
    </Page>
  );
}

const s = StyleSheet.create({
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: k.line2,
    borderRadius: 99,
    paddingHorizontal: 16,
    height: 46,
  },
  ask: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 14,
    padding: 12,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: `${k.amber}8c`,
    backgroundColor: `${k.amber}12`,
  },
  letter: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  up: {
    position: "absolute",
    right: -3,
    bottom: -3,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: k.bg,
  },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: {
    flexBasis: "30%",
    flexGrow: 1,
    maxWidth: "32%",
    alignItems: "center",
    gap: 5,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: k.line,
  },
});
