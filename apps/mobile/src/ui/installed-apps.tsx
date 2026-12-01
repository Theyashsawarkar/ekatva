/**
 * Apps installed from the laptop (core/packages.ts): an agent's build, sent
 * and installed through ekatva. Each one's name, version, who sent it and
 * when; Open, Uninstall (Android asks you), or Forget one that's gone.
 * Search (any words, in any order, on the name and the package) and sort.
 */
import type { PhonePackage, ShelfItem } from "@ekatva/protocol";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppState, View } from "react-native";
import type { PhonePackages } from "../core/packages";
import { AppLogo } from "./app-logo";
import { errorText } from "./errors";
import { H2, List, Pill, Txt, toast } from "./lac";
import { useApp, useLink } from "./state";
import { k } from "./theme";

export type Sort = "newest" | "oldest" | "name" | "name-desc";
export const SORTS: { value: Sort; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "name", label: "Name A–Z" },
  { value: "name-desc", label: "Name Z–A" },
];

/** Any of the search's words, in any order, case-insensitive. */
export const matches = (query: string, hay: string) => {
  const h = hay.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => h.includes(w));
};

const day = (ms: number) =>
  new Date(ms).toLocaleString([], {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/**
 * The Apps tab's last two sections (its search and sort apply): new builds
 * from your agents (the laptop's shelf), then the apps installed from the
 * laptop. Says how many it shows (onCount), for the tab's empty state.
 */
export function InstalledApps({
  query,
  sort,
  onCount,
}: {
  query: string;
  sort: Sort;
  onCount?: (n: number) => void;
}) {
  const { session } = useApp();
  const packages = session?.services.packages ?? null;
  const [list, setList] = useState<PhonePackage[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // The laptop's shelf: what the agents built (quietly nothing without the grant).
  const link = useLink();
  const client = link.status === "online" ? session?.link.client : null;
  const [shelf, setShelf] = useState<ShelfItem[]>([]);
  /** Why the shelf can't be read (not allowed, an older laptop), said instead of an empty list. */
  const [shelfError, setShelfError] = useState<string | null>(null);
  useEffect(() => {
    if (!client) return;
    client.shelf.list.query().then(
      (l) => {
        setShelf(l);
        setShelfError(null);
      },
      (e: unknown) => {
        setShelf([]);
        setShelfError(errorText(e));
      },
    );
  }, [client]);
  /** The newest build of each app on the shelf. */
  const newest = useMemo(() => {
    const by = new Map<string, ShelfItem>();
    for (const it of shelf) {
      const was = by.get(it.package);
      if (!was || it.versionCode > was.versionCode) by.set(it.package, it);
    }
    return [...by.values()].sort((a, b) => b.at - a.at);
  }, [shelf]);

  const read = useCallback(async () => {
    if (!packages) return;
    setList(await packages.list().catch(() => []));
  }, [packages]);
  useEffect(() => {
    void read();
  }, [read]);
  // An install finished (one started from the laptop too): the list again.
  // And coming back to ekatva (installed or removed meanwhile).
  useEffect(() => {
    const pk = session?.services.packages as unknown as
      | { watch?(cb: (jobs: { id: string; stage: string }[]) => void): () => void }
      | undefined;
    const done = new Set<string>();
    const off = pk?.watch?.((jobs) => {
      for (const j of jobs)
        if (j.stage === "done" && !done.has(j.id)) {
          done.add(j.id);
          void read();
        }
    });
    const sub = AppState.addEventListener("change", (st) => st === "active" && void read());
    return () => {
      off?.();
      sub.remove();
    };
  }, [session, read]);

  const shown = useMemo(() => {
    const out = (list ?? []).filter((p) => matches(query, `${p.label} ${p.package}`));
    const byName = (a: PhonePackage, b: PhonePackage) =>
      a.label.localeCompare(b.label) || a.package.localeCompare(b.package);
    return out.sort((a, b) =>
      sort === "newest"
        ? b.updatedAt - a.updatedAt || byName(a, b)
        : sort === "oldest"
          ? a.updatedAt - b.updatedAt || byName(a, b)
          : sort === "name"
            ? byName(a, b)
            : byName(b, a),
    );
  }, [list, query, sort]);

  const builds = useMemo(() => {
    const out = newest.filter((it) => matches(query, `${it.label} ${it.package} ${it.from}`));
    const byName = (a: ShelfItem, b: ShelfItem) => a.label.localeCompare(b.label);
    return out.sort((a, b) =>
      sort === "oldest"
        ? a.at - b.at
        : sort === "name"
          ? byName(a, b)
          : sort === "name-desc"
            ? byName(b, a)
            : b.at - a.at,
    );
  }, [newest, query, sort]);
  const count = builds.length + shown.length;
  useEffect(() => onCount?.(count), [count, onCount]);

  if (!packages || (!list?.length && !newest.length)) return null;

  const run = async (what: string, f: () => Promise<unknown>) => {
    setBusy(what);
    // No try/finally (the React Compiler leaves a component with one alone).
    try {
      await f();
    } catch (e) {
      toast(errorText(e));
    }
    setBusy(null);
    void read();
  };

  return (
    <View style={{ marginBottom: 18 }}>
      {shelfError ? (
        <Txt size={12.5} color={k.amber} style={{ marginBottom: 8 }}>
          The laptop's app shelf: {shelfError}
        </Txt>
      ) : null}
      {builds.length ? (
        <>
          <H2>New from your agents</H2>
          <List style={{ marginBottom: 18 }}>
            {builds.map((it) => {
              const have = list?.find((p) => p.package === it.package && p.present);
              const verb = !have
                ? "Install"
                : it.versionCode > have.versionCode
                  ? `Update to ${it.versionName}`
                  : "Reinstall";
              return (
                <View
                  key={it.id}
                  style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14 }}
                >
                  <AppLogo name={it.label} pkg={have ? it.package : null} size={42} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Txt w="600" size={15} lines={1}>
                      {it.label}{" "}
                      <Txt size={12.5} color={k.sub}>
                        {it.versionName}
                      </Txt>
                    </Txt>
                    <Txt size={12} color={k.sub} lines={1}>
                      {(it.size / 1048576).toFixed(1)} MB · {day(it.at)} · {it.from}
                      {have ? ` · on the phone: ${have.versionName}` : ""}
                    </Txt>
                  </View>
                  <Pill
                    label={busy === `get ${it.id}` ? "…" : verb}
                    tone={have && it.versionCode <= have.versionCode ? "ghost" : "amber"}
                    onPress={() =>
                      void run(`get ${it.id}`, () => packages.fetch(it, "you, on the phone"))
                    }
                  />
                </View>
              );
            })}
          </List>
        </>
      ) : null}
      {shown.length ? <H2>Installed from the laptop</H2> : null}
      {!shown.length ? null : (
        <List>
          {shown.map((p) => (
            <View key={p.package} style={{ paddingVertical: 12, paddingHorizontal: 14, gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <AppLogo name={p.label} pkg={p.present ? p.package : null} size={42} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt w="600" size={15} lines={1} color={p.present ? k.text : k.sub}>
                    {p.label}{" "}
                    <Txt size={12.5} color={k.sub}>
                      {p.versionName}
                    </Txt>
                  </Txt>
                  <Txt size={12} color={k.mute} lines={1}>
                    {p.package}
                  </Txt>
                  <Txt size={12} color={k.sub} lines={1}>
                    {p.present ? `${day(p.updatedAt)} · ${p.from}` : "Not on the phone any more"}
                  </Txt>
                </View>
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {p.present ? (
                  <>
                    <Pill
                      label="Open"
                      tone="ghost"
                      onPress={() => void run(`open ${p.package}`, () => packages.open(p.package))}
                    />
                    <Pill
                      label={busy === `rm ${p.package}` ? "Asking…" : "Uninstall"}
                      tone="ghost"
                      onPress={() =>
                        void run(`rm ${p.package}`, async () => {
                          const r = await packages.uninstall(p.package, "you, on the phone");
                          if (r.value.outcome === "uninstalled") toast(`Uninstalled ${p.label}`);
                        })
                      }
                    />
                  </>
                ) : (
                  <Pill
                    label="Forget"
                    tone="ghost"
                    onPress={() =>
                      void run(`forget ${p.package}`, () =>
                        (packages as unknown as PhonePackages).forget(p.package),
                      )
                    }
                  />
                )}
              </View>
            </View>
          ))}
        </List>
      )}
    </View>
  );
}
