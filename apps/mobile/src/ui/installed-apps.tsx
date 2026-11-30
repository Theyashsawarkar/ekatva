/**
 * Apps installed from the laptop (core/packages.ts): an agent's build, sent
 * and installed through ekatva. Each one's name, version, who sent it and
 * when; Open, Uninstall (Android asks you), or Forget one that's gone.
 * Search (any words, in any order, on the name and the package) and sort.
 */
import type { PhonePackage } from "@ekatva/protocol";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import type { PhonePackages } from "../core/packages";
import { errorText } from "./errors";
import { Icon } from "./icon";
import { H2, List, Pill, Txt, toast } from "./lac";
import { useApp } from "./state";
import { font, k } from "./theme";

type Sort = "newest" | "oldest" | "name" | "name-desc";
const SORTS: { value: Sort; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "name", label: "Name A–Z" },
  { value: "name-desc", label: "Name Z–A" },
];

const day = (ms: number) =>
  new Date(ms).toLocaleString([], {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

export function InstalledApps() {
  const { session } = useApp();
  const packages = session?.services.packages ?? null;
  const [list, setList] = useState<PhonePackage[] | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("newest");
  const [busy, setBusy] = useState<string | null>(null);

  const read = useCallback(async () => {
    if (!packages) return;
    setList(await packages.list().catch(() => []));
  }, [packages]);
  useEffect(() => {
    void read();
  }, [read]);

  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const out = (list ?? []).filter((p) => {
      const hay = `${p.label} ${p.package}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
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

  if (!packages || !list?.length) return null;

  const run = async (what: string, f: () => Promise<unknown>) => {
    setBusy(what);
    try {
      await f();
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(null);
      void read();
    }
  };

  return (
    <View style={{ marginBottom: 18 }}>
      <H2>Installed from the laptop</H2>
      <Txt size={13} color={k.sub} style={{ marginBottom: 10, lineHeight: 19 }}>
        Builds your agents sent. A new app asked you first; updates of these go in by themselves.
      </Txt>
      {list.length > 3 ? (
        <View style={{ gap: 8, marginBottom: 10 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              borderWidth: 1,
              borderColor: k.line2,
              borderRadius: 99,
              paddingHorizontal: 14,
              paddingVertical: 9,
            }}
          >
            <Icon name="search" size={16} color={k.mute} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search by name or package"
              placeholderTextColor={k.mute}
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Search the installed apps"
              style={{ flex: 1, color: k.text, fontFamily: font.body, fontSize: 14.5, padding: 0 }}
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
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            {SORTS.map((o) => (
              <Pill
                key={o.value}
                label={o.label}
                tone={sort === o.value ? "amber" : "ghost"}
                onPress={() => setSort(o.value)}
              />
            ))}
          </View>
        </View>
      ) : null}
      {!shown.length ? (
        <Txt size={13.5} color={k.mute} style={{ marginBottom: 6 }}>
          No app matches “{query}”.
        </Txt>
      ) : (
        <List>
          {shown.map((p) => (
            <View key={p.package} style={{ paddingVertical: 12, paddingHorizontal: 14, gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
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
