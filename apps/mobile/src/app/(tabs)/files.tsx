import type { FileEntry, FileKind } from "@ekatva/protocol";
import * as Device from "expo-device";
import { router } from "expo-router";
import { memo, useEffect, useState } from "react";
import { Alert, AppState, FlatList, Pressable, ScrollView, TextInput, View } from "react-native";
import { type PhoneStorage, phone } from "../../../modules/ekatva-phone";
import { errorText } from "../../ui/errors";
import { bySort, FILE_SORTS, type FileSort } from "../../ui/files/sort";
import { KIND_LOOK, StorageTile, size as short } from "../../ui/files/storage-tile";
import { Dropdown, matchesAll } from "../../ui/history/tools";
import { Icon, type IconName } from "../../ui/icon";
import { Btn, Field, H2, Item, Overlay, Page, Panel, Sheet, Txt, toast } from "../../ui/lac";
import { pickDocuments } from "../../ui/pick";
import { useApp, useLaptop, useLink, usePoll } from "../../ui/state";
import { font, k } from "../../ui/theme";
import { downloadToPhone, eachPiece, shareFromLaptop, size } from "../../ui/transfer";

/** The phone's storage, read at most once a minute (read in effects only, never while drawing). */
let phoneStoreCache: { at: number; v: PhoneStorage } | null = null;

/** A phone path as Files shows it (~/Download/x), or null outside the shared storage. */
function underRoot(root: string, path: string): string | null {
  if (!root) return null;
  if (path === root) return "~";
  return path.startsWith(`${root}/`) ? `~${path.slice(root.length)}` : null;
}

/** A file's short type, as its recent card shows it (".ts"). */
const extOf = (e: FileEntry) =>
  e.name.includes(".") ? `.${(e.name.split(".").pop() ?? "").toLowerCase().slice(0, 4)}` : "";

/** A folder's icon by what it holds (F1): downloads, pictures, documents, music… */
function placeIcon(name: string): IconName {
  const n = name.toLowerCase();
  if (n === "download" || n === "downloads") return "download";
  if (n === "dcim" || n === "pictures" || n === "photos" || n === "screenshots") return "image";
  if (n === "documents" || n === "docs") return "doc";
  if (n === "music" || n === "podcasts" || n === "audiobooks") return "music";
  if (n === "videos" || n === "movies") return "video";
  if (n === "codes" || n === "code" || n === "projects" || n === "src") return "code";
  if (n === "desktop") return "laptop";
  return "folder";
}

const glyphOf = (e: FileEntry): IconName =>
  e.kind === "dir" ? placeIcon(e.name) : e.mime?.startsWith("image/") ? "image" : "doc";

/** The phone's places worth showing first, when they exist. */
const PHONE_PLACES = ["DCIM", "Download", "Documents", "Pictures", "Music", "Movies"];

/** Places worth showing first, when they exist. */
const PLACES = [
  "Downloads",
  "codes",
  "personal",
  "Documents",
  "Pictures",
  "Desktop",
  "Music",
  "Videos",
];

const day = (ms: number) => {
  const d = new Date(ms);
  return new Date().toDateString() === d.toDateString()
    ? "today"
    : d.toLocaleDateString([], { day: "numeric", month: "short" });
};

type Side = "laptop" | "phone";

export default function Files() {
  const { session, confirm } = useApp();
  const link = useLink();
  const laptop = useLaptop();
  const name0 = laptop?.name ?? "Laptop";
  const client = link.status === "online" ? session?.link.client : null;
  const [side, setSide] = useState<Side>("laptop");
  const [path, setPath] = useState("~");
  const listing = usePoll(
    () =>
      side === "phone"
        ? (session?.files.list(path, { allowPrivate: false }) ?? null)
        : (client?.files.list.query({ path }) ?? null),
    [client, session, side, path],
    // The phone's own folders reload when you come back here, not on a timer.
    side === "phone" ? 10 * 60_000 : 15_000,
  );
  const home = path === "~";
  const laptopHome = home && side === "laptop";
  const overview = usePoll(
    () => (laptopHome ? (client?.files.overview.query() ?? null) : null),
    [client, laptopHome],
    60_000,
  );
  // The phone's own storage and what fills it (native: an older build has none).
  const phoneHome = home && side === "phone";
  const [phoneStore, setPhoneStore] = useState<PhoneStorage | null>(null);
  const [storeTick, setStoreTick] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: storeTick reads it again
  useEffect(() => {
    if (!phoneHome || typeof phone?.storageKinds !== "function") return;
    let live = true;
    // Read at most once a minute (a phone with many files takes a moment);
    // coming back to ekatva (all-files access just allowed?) reads it again.
    const fresh = phoneStoreCache && Date.now() - phoneStoreCache.at < 60_000;
    if (fresh && phoneStoreCache) setPhoneStore(phoneStoreCache.v);
    else
      void phone
        .storageKinds()
        .then((v) => {
          phoneStoreCache = { at: Date.now(), v };
          if (live) setPhoneStore(v);
        })
        .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [phoneHome, storeTick]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (st) => {
      if (st !== "active") return;
      phoneStoreCache = null;
      setStoreTick((n) => n + 1);
    });
    return () => sub.remove();
  }, []);
  /** A kind's biggest files, in a sheet (tapped in the storage tile). */
  const [kindOpen, setKindOpen] = useState<FileKind | null>(null);
  const [biggest, setBiggest] = useState<
    { name: string; dir: string | null; full?: string; size: number }[] | null
  >(null);
  const openKind = (kind: FileKind) => {
    setKindOpen(kind);
    setBiggest(null);
    if (side === "phone") {
      const root = phoneStore?.root ?? "";
      const top = phoneStore?.kinds.find((x) => x.kind === kind)?.top ?? [];
      setBiggest(
        top.map((f) => ({
          name: f.name,
          // Outside the shared storage (an SD card): its full folder, not a place to go.
          dir: underRoot(root, f.path.slice(0, f.path.length - f.name.length - 1)),
          full: f.path.slice(0, f.path.length - f.name.length - 1),
          size: f.size,
        })),
      );
    } else
      void client?.files.biggest
        .query({ kind, limit: 30 })
        .then((l) =>
          setBiggest(
            l.map((e) => ({
              name: e.name,
              dir: e.path.slice(0, Math.max(1, e.path.length - e.name.length - 1)),
              size: e.size ?? 0,
            })),
          ),
        )
        .catch(() => setBiggest([]));
  };
  const places = home
    ? (side === "laptop" ? PLACES : PHONE_PLACES).filter((pl) =>
        (listing.data ?? []).some((e) => e.kind === "dir" && e.name === pl),
      )
    : [];
  const [counts, setCounts] = useState<Record<string, number>>({});
  const placeKey = places.join(",");
  useEffect(() => {
    if (!placeKey) return;
    for (const name of placeKey.split(",")) {
      const list =
        side === "phone"
          ? session?.files.list(`~/${name}`, { allowPrivate: false })
          : client?.files.list.query({ path: `~/${name}` });
      void list
        ?.then((l) =>
          setCounts((c0) => ({
            ...c0,
            [`${side}:${name}`]: l.filter((e) => !e.name.startsWith(".")).length,
          })),
        )
        .catch(() => undefined);
    }
  }, [client, session, side, placeKey]);
  const [renaming, setRenaming] = useState<FileEntry | null>(null);
  const [name, setName] = useState("");
  const [folder, setFolder] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState<string | null>(null);
  const [sort, setSort] = useState<FileSort>("name");
  const parts = path === "~" ? ["~"] : ["~", ...path.slice(2).split("/")];
  const crumbs = parts.map((part, i) => ({
    part: i === 0 ? "Home" : part,
    path: i === 0 ? "~" : `~/${parts.slice(1, i + 1).join("/")}`,
  }));
  const switchSide = (s0: Side) => {
    setSide(s0);
    setPath("~");
    setSearch(null);
  };
  const go = (p0: string) => {
    setPath(p0);
    setSearch(null);
  };

  const run = async (label: string, f: () => Promise<unknown>) => {
    setBusy(label);
    setError(null);
    await f()
      .then(() => listing.reload())
      .catch((e: unknown) => setError(errorText(e)))
      .finally(() => setBusy(null));
  };

  const upload = async () => {
    const r = await pickDocuments(false);
    if (r.canceled || !r.assets[0] || !client) return;
    const a = r.assets[0];
    await run(`Sending ${a.name}`, async () => {
      const target = `${path}/${a.name}`;
      // Piece by piece from the file (512 KiB), never the whole file in memory.
      await eachPiece(a.uri, async (data, offset) => {
        await client.files.write.mutate({
          path: target,
          data,
          mode: offset === 0 ? "create" : "append",
        });
      });
    });
  };

  const open = (e: FileEntry) => {
    if (e.kind === "dir") return go(e.path);
    if (side === "phone") return toast("It's on this phone");
    router.push({
      pathname: "/file",
      params: { path: e.path, name: e.name, size: String(e.size), mime: e.mime ?? "" },
    });
  };

  const actions = (e: FileEntry) =>
    Alert.alert(e.name, `${e.kind === "dir" ? "Folder" : size(e.size)}, ${e.path}`, [
      {
        text: "Rename",
        onPress: () => {
          setRenaming(e);
          setName(e.name);
        },
      },
      ...(e.kind === "file"
        ? [
            {
              text: "Download to the phone",
              onPress: () => void run(`Downloading ${e.name}`, () => downloadToPhone(client!, e)),
            },
            {
              text: "Share…",
              onPress: () => void run(`Getting ${e.name}`, () => shareFromLaptop(client!, e)),
            },
          ]
        : []),
      {
        text: "Delete",
        style: "destructive" as const,
        onPress: () =>
          void confirm(`Delete ${e.name} on the laptop?`).then(async (ok) => {
            if (ok)
              await run(`Deleting ${e.name}`, () => client!.files.remove.mutate({ path: e.path }));
          }),
      },
      { text: "Cancel", style: "cancel" as const },
    ]);

  const plus = () =>
    Alert.alert(`Add to ${path === "~" ? name0 : path}`, undefined, [
      { text: "Upload a file", onPress: () => void upload() },
      { text: "New folder", onPress: () => setFolder("") },
      { text: "Cancel", style: "cancel" },
    ]);

  const all = (listing.data ?? []).filter((e) => !e.name.startsWith("."));
  const q = search?.trim() ?? "";
  // Folders first, then by the chosen sort (the path breaks ties); at the
  // top folder the places stay first, in their own order.
  const sorted = [...all].sort(
    (a, b) => Number(b.kind === "dir") - Number(a.kind === "dir") || bySort(sort, a, b),
  );
  const rows = (
    home
      ? [
          ...places.flatMap((pl) => sorted.filter((e) => e.name === pl)),
          ...sorted.filter((e) => !places.includes(e.name)),
        ]
      : sorted
  ).filter((e) => !q || matchesAll(q, e.name));
  const dirs = rows.filter((e) => e.kind === "dir").length;
  const disk = overview.data?.disk;
  // Recent: the laptop's from its overview, the phone's from its index (newest first).
  const root = phoneStore?.root ?? "";
  const recent: FileEntry[] =
    side === "laptop"
      ? (overview.data?.recent ?? [])
      : (phoneStore?.recent ?? [])
          .filter((f) => underRoot(root, f.path) !== null)
          .map((f) => ({
            name: f.name,
            path: underRoot(root, f.path) ?? "~",
            kind: "file" as const,
            size: f.size,
            mtime: f.at,
            mime: /\.(jpe?g|png|gif|webp|heic|heif|avif|bmp)$/i.test(f.name)
              ? "image/*"
              : undefined,
          }));
  const [allRecent, setAllRecent] = useState(false);
  const offline = side === "laptop" && !client;

  /** Recent files as cards, with "see all" (F1): the laptop's or the phone's. */
  const recentRow = () => (
    <>
      <View style={st.recentHead}>
        <H2>Recent</H2>
        <Pressable
          onPress={() => setAllRecent(true)}
          accessibilityRole="button"
          accessibilityLabel="See all recent files"
          hitSlop={8}
        >
          <Txt size={13} color={k.mute}>
            see all
          </Txt>
        </Pressable>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -20 }}
        contentContainerStyle={{ gap: 12, paddingHorizontal: 20 }}
      >
        {recent.map((e) => (
          <Pressable
            key={e.path}
            onPress={() => open(e)}
            onLongPress={side === "laptop" ? () => actions(e) : undefined}
            accessibilityRole="button"
            accessibilityLabel={`${e.name}, ${size(e.size)}`}
            style={{ width: 112 }}
          >
            <View style={st.preview}>
              {e.mime?.startsWith("image/") || !extOf(e) ? (
                <Icon name={glyphOf(e)} size={28} color={k.sub} />
              ) : (
                <Txt display w="600" size={18} color={k.sub}>
                  {extOf(e)}
                </Txt>
              )}
            </View>
            <Txt w="500" size={13.5} lines={1}>
              {e.name}
            </Txt>
            <Txt size={12} color={k.mute} lines={1}>
              {size(e.size)}
            </Txt>
          </Pressable>
        ))}
      </ScrollView>
    </>
  );

  return (
    <Page
      title="Files"
      scroll={false}
      bottom={0}
      right={
        <View style={{ flexDirection: "row", gap: 16 }}>
          <Pressable
            onPress={() => setSearch(search === null ? "" : null)}
            accessibilityRole="button"
            accessibilityLabel={search === null ? "Search this folder" : "Stop searching"}
            hitSlop={10}
          >
            <Icon name={search === null ? "search" : "close"} color={k.brass2} />
          </Pressable>
          {side === "laptop" && client ? (
            <Pressable
              onPress={plus}
              accessibilityRole="button"
              accessibilityLabel="Upload a file or make a folder here"
              hitSlop={10}
            >
              <Icon name="plus" color={k.brass2} />
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => switchSide(side === "laptop" ? "phone" : "laptop")}
            accessibilityRole="button"
            accessibilityLabel={
              side === "laptop" ? "Switch to this phone's files" : `Switch to ${name0}'s files`
            }
            hitSlop={10}
          >
            <Icon name="swap" color={k.brass2} />
          </Pressable>
        </View>
      }
    >
      <FlatList
        data={offline ? [] : rows}
        keyExtractor={(e) => e.path}
        ListHeaderComponent={
          <>
            {search !== null ? (
              <View style={st.search}>
                <Icon name="search" size={17} color={k.mute} />
                <TextInput
                  value={search}
                  onChangeText={setSearch}
                  autoFocus
                  placeholder={`Search ${home ? "here" : (parts[parts.length - 1] ?? "")}`}
                  placeholderTextColor={k.mute}
                  style={st.searchInput}
                  autoCapitalize="none"
                  autoCorrect={false}
                  accessibilityLabel="Search this folder"
                />
                {search ? (
                  <Pressable
                    onPress={() => setSearch("")}
                    accessibilityRole="button"
                    accessibilityLabel="Clear the search"
                    hitSlop={8}
                  >
                    <Icon name="close" size={15} color={k.sub} />
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {offline ? (
              <View style={{ alignItems: "center", paddingVertical: 48, gap: 8 }}>
                <Icon name="offline" size={36} color={k.mute} />
                <Txt display w="600" size={19}>
                  Not connected
                </Txt>
                <Txt size={14} color={k.sub} align="center">
                  {name0}'s files show up here when the phone reaches it.
                </Txt>
              </View>
            ) : null}

            {!offline && !home ? (
              <View style={st.crumbs}>
                {crumbs.map((cr, i) => {
                  const last = i === crumbs.length - 1;
                  return (
                    <View key={cr.path} style={{ flexDirection: "row", gap: 6 }}>
                      {i ? (
                        <Txt size={14} color={k.sub}>
                          /
                        </Txt>
                      ) : null}
                      <Pressable
                        onPress={() => go(cr.path)}
                        disabled={last}
                        hitSlop={6}
                        accessibilityRole="link"
                      >
                        <Txt size={14} w={last ? "600" : "400"} color={last ? k.text : k.sub}>
                          {cr.part}
                        </Txt>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            ) : null}

            {phoneHome && search === null && phoneStore ? (
              <StorageTile
                device="phone"
                name="This phone"
                sub={Device.deviceName ?? Device.modelName ?? "Android"}
                total={phoneStore.total}
                free={phoneStore.free}
                kinds={phoneStore.limited ? null : phoneStore.kinds}
                onKind={openKind}
                note={
                  phoneStore.limited
                    ? {
                        text: "Allow all-files access to see what fills it",
                        onPress:
                          typeof phone?.requestAllFiles === "function"
                            ? () => phone?.requestAllFiles()
                            : undefined,
                      }
                    : undefined
                }
              />
            ) : null}
            {phoneHome && search === null && recent.length ? recentRow() : null}
            {phoneHome && search === null && places.length ? <H2>Places</H2> : null}
            {laptopHome && client && search === null ? (
              <>
                {disk ? (
                  <StorageTile
                    device="laptop"
                    name={name0}
                    sub="Laptop"
                    total={disk.total}
                    free={disk.free}
                    kinds={overview.data?.kinds?.items ?? null}
                    onKind={openKind}
                  />
                ) : null}
                {recent.length ? recentRow() : null}
                <H2>Places</H2>
              </>
            ) : null}

            {!offline && listing.data && all.length ? (
              <View style={st.listHead}>
                <Txt size={13} color={k.mute} style={{ flex: 1 }} lines={1}>
                  {dirs ? `${dirs} folder${dirs === 1 ? "" : "s"}` : ""}
                  {dirs && rows.length - dirs ? " · " : ""}
                  {rows.length - dirs
                    ? `${rows.length - dirs} file${rows.length - dirs === 1 ? "" : "s"}`
                    : ""}
                </Txt>
                <Dropdown what="Sort" value={sort} onChange={setSort} options={FILE_SORTS} />
              </View>
            ) : null}

            {busy ? (
              <Txt size={14} color={k.brass2} style={{ marginBottom: 10 }}>
                {busy}…
              </Txt>
            ) : null}
            {error || listing.error ? (
              <Panel style={{ padding: 14, marginBottom: 12, borderColor: `${k.rose}73` }}>
                <Txt size={14} color={k.rose}>
                  {error ?? listing.error}
                </Txt>
              </Panel>
            ) : null}
            {folder !== null && client ? (
              <Panel style={{ padding: 16, marginBottom: 12 }}>
                <Field label="New folder" value={folder} onChangeText={setFolder} autoFocus />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Btn
                    label="Make it"
                    kind="solid"
                    style={{ flex: 1 }}
                    disabled={!folder.trim()}
                    onPress={() =>
                      void run("Making the folder", () =>
                        client.files.mkdir.mutate({ path: `${path}/${folder.trim()}` }),
                      ).then(() => setFolder(null))
                    }
                  />
                  <Btn label="Cancel" style={{ flex: 1 }} onPress={() => setFolder(null)} />
                </View>
              </Panel>
            ) : null}
            {renaming && client ? (
              <Panel style={{ padding: 16, marginBottom: 12 }}>
                <Field
                  label={`Rename ${renaming.name}`}
                  value={name}
                  onChangeText={setName}
                  autoFocus
                />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Btn
                    label="Rename"
                    kind="solid"
                    style={{ flex: 1 }}
                    disabled={!name.trim() || name === renaming.name}
                    onPress={() =>
                      void run("Renaming", () =>
                        client.files.move.mutate({
                          from: renaming.path,
                          to: `${path}/${name.trim()}`,
                          overwrite: false,
                        }),
                      ).then(() => setRenaming(null))
                    }
                  />
                  <Btn label="Cancel" style={{ flex: 1 }} onPress={() => setRenaming(null)} />
                </View>
              </Panel>
            ) : null}
          </>
        }
        renderItem={({ item, index }) => (
          <FileRow
            e={item}
            first={index === 0}
            last={index === rows.length - 1}
            sub={
              item.kind === "dir"
                ? counts[`${side}:${item.name}`] != null && home
                  ? `${counts[`${side}:${item.name}`]} items`
                  : "Folder"
                : `${size(item.size)}, ${day(item.mtime)}`
            }
            onOpen={open}
            onMore={side === "laptop" ? actions : undefined}
          />
        )}
        getItemLayout={(_, index) => ({ length: ROW, offset: ROW * index, index })}
        ListEmptyComponent={
          offline ? undefined : (
            <Panel style={{ padding: 16 }}>
              <Txt size={14} color={k.sub}>
                {!listing.data ? "Loading…" : q ? `Nothing here matches “${q}”.` : "Empty folder"}
              </Txt>
            </Panel>
          )
        }
        contentContainerStyle={{ paddingBottom: 120 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        initialNumToRender={14}
        windowSize={7}
        removeClippedSubviews
      />
      {allRecent ? (
        <Overlay onClose={() => setAllRecent(false)}>
          <Sheet title="Recent" onClose={() => setAllRecent(false)}>
            <Txt size={13} color={k.sub} style={{ marginBottom: 12 }}>
              On {side === "laptop" ? name0 : "this phone"}, newest first.
            </Txt>
            <View
              style={{ borderWidth: 1, borderColor: k.line, borderRadius: 20, overflow: "hidden" }}
            >
              {recent.map((e, i) => (
                <Item
                  key={e.path}
                  glyph={glyphOf(e)}
                  title={e.name}
                  sub={`${size(e.size)}, ${day(e.mtime)}`}
                  style={i ? { borderTopWidth: 1, borderColor: k.line } : undefined}
                  onPress={() => {
                    setAllRecent(false);
                    open(e);
                  }}
                />
              ))}
            </View>
          </Sheet>
        </Overlay>
      ) : null}
      {kindOpen ? (
        <Overlay onClose={() => setKindOpen(null)}>
          <Sheet
            title={`${KIND_LOOK[kindOpen].label}, biggest first`}
            onClose={() => setKindOpen(null)}
          >
            <Txt size={13} color={k.sub} style={{ marginBottom: 12 }}>
              On {side === "laptop" ? name0 : "this phone"}. Tap one to open its folder.
            </Txt>
            {biggest === null ? (
              <Txt size={14} color={k.sub}>
                Loading…
              </Txt>
            ) : !biggest.length ? (
              <Txt size={14} color={k.sub}>
                None found.
              </Txt>
            ) : (
              <View
                style={{
                  borderWidth: 1,
                  borderColor: k.line,
                  borderRadius: 20,
                  overflow: "hidden",
                }}
              >
                {biggest.map((f, i) => (
                  <Item
                    key={`${f.dir ?? f.full}/${f.name}`}
                    glyph={KIND_LOOK[kindOpen].icon}
                    glyphColor={KIND_LOOK[kindOpen].color}
                    title={f.name}
                    sub={f.dir ?? f.full}
                    right={
                      <Txt size={12.5} w="600" color={k.sub}>
                        {short(f.size)}
                      </Txt>
                    }
                    style={i ? { borderTopWidth: 1, borderColor: k.line } : undefined}
                    onPress={
                      f.dir === null
                        ? undefined
                        : () => {
                            setKindOpen(null);
                            go(f.dir ?? "~");
                          }
                    }
                  />
                ))}
              </View>
            )}
          </Sheet>
        </Overlay>
      ) : null}
    </Page>
  );
}

const st = {
  listHead: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    marginBottom: 10,
  },
  recentHead: {
    flexDirection: "row" as const,
    alignItems: "baseline" as const,
    justifyContent: "space-between" as const,
  },
  search: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    backgroundColor: k.ink2,
    borderWidth: 1,
    borderColor: k.line2,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 46,
    marginBottom: 16,
  },
  searchInput: { flex: 1, color: k.text, fontFamily: font.body, fontSize: 15, padding: 0 },
  crumbs: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 6,
    alignItems: "center" as const,
    marginBottom: 12,
  },
  preview: {
    height: 136,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: k.line,
    backgroundColor: k.ink2,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 8,
  },
};

/** A row's height, fixed so the list can place rows without measuring them. */
const ROW = 64;

/** One file or folder: drawn again only when its own entry changes. */
const FileRow = memo(function FileRow({
  e,
  first,
  last,
  sub,
  onOpen,
  onMore,
}: {
  e: FileEntry;
  first: boolean;
  last: boolean;
  sub: string;
  onOpen: (e: FileEntry) => void;
  onMore?: (e: FileEntry) => void;
}) {
  return (
    <View
      style={{
        height: ROW,
        backgroundColor: k.ink2,
        borderColor: k.line,
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderTopWidth: first ? 1 : 0,
        borderBottomWidth: last ? 1 : 0,
        borderTopLeftRadius: first ? 20 : 0,
        borderTopRightRadius: first ? 20 : 0,
        borderBottomLeftRadius: last ? 20 : 0,
        borderBottomRightRadius: last ? 20 : 0,
        overflow: "hidden",
      }}
    >
      {first ? null : <View style={{ height: 1, marginLeft: 62, backgroundColor: k.line }} />}
      <Item
        glyph={glyphOf(e)}
        title={e.name}
        sub={sub}
        onPress={() => onOpen(e)}
        onLongPress={onMore ? () => onMore(e) : undefined}
        style={{ flex: 1 }}
        right={
          onMore ? (
            <Pressable
              onPress={() => onMore(e)}
              accessibilityRole="button"
              accessibilityLabel={`Rename, download or delete ${e.name}`}
              hitSlop={12}
            >
              <Icon name="more" color={k.mute} />
            </Pressable>
          ) : null
        }
      />
    </View>
  );
});
