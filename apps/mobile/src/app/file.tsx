/**
 * A laptop file, seen whole on the phone (2026-11-30), edge to edge on black:
 * a picture you can pinch, drag and double-tap to zoom; a PDF read page by
 * page (Android's own renderer), a tap on a page opening it to zoom; text and
 * code with its colours. One tap on a picture hides the title and the button
 * (another brings them back). Anything else: download it.
 */
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import * as Sharing from "expo-sharing";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { phone } from "../../modules/ekatva-phone";
import { highlight } from "../core/highlight";
import { errorText } from "../ui/errors";
import { Icon } from "../ui/icon";
import { Navbar, Panel, Txt, toast } from "../ui/lac";
import { useApp, useLink } from "../ui/state";
import { font, k } from "../ui/theme";
import { downloadToPhone, fetchFile, shareFromLaptop, size } from "../ui/transfer";
import { ZoomView } from "../ui/zoom-view";

const PREVIEW = 512 * 1024;
const VAGDEVI = "io.github.theyashsawarkar.vagdevi";
/** Code's colours: the same as in the chat (fixed, for the black). */
const CODE: Record<string, string> = {
  plain: "#e6dfd5",
  punct: "#a99f93",
  kw: "#d4a0e0",
  str: "#a8cf9a",
  com: "#7d7468",
  num: "#e8b26a",
  fn: "#86b4e8",
  type: "#e3cfa9",
  key: "#86b4e8",
  add: "#a8cf9a",
  del: "#ec8a86",
};

export default function FileView() {
  const p = useLocalSearchParams<{ path: string; name: string; size: string; mime: string }>();
  const { session } = useApp();
  const link = useLink();
  const client = link.status === "online" ? session?.link.client : null;
  const insets = useSafeAreaInsets();
  const [text, setText] = useState<string | null>(null);
  const [image, setImage] = useState<{ uri: string; aspect: number } | null>(null);
  const [pdf, setPdf] = useState<{
    uri: string;
    sizes: { width: number; height: number }[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chrome, setChrome] = useState(true);
  const bytes = Number(p.size);
  const isPdf = p.mime === "application/pdf" || /\.pdf$/i.test(p.name ?? "");
  const isImage = !isPdf && p.mime?.startsWith("image/") && p.mime !== "image/svg+xml";
  const isText =
    !isPdf &&
    !isImage &&
    (!p.mime || p.mime.startsWith("text/") || /json|xml|javascript|svg|yaml|toml/.test(p.mime));
  const ext = (p.name ?? "").split(".").pop() ?? "";

  useEffect(() => {
    if (!client) return;
    if (isImage && bytes < 25 * 1024 * 1024) {
      fetchFile(client, p.path, p.name).then(
        (f) =>
          Image.getSize(
            f.uri,
            (w, h) => setImage({ uri: f.uri, aspect: w / Math.max(1, h) }),
            () => setImage({ uri: f.uri, aspect: 1 }),
          ),
        (e: unknown) => setError(errorText(e)),
      );
    } else if (isPdf && bytes < 60 * 1024 * 1024) {
      fetchFile(client, p.path, p.name)
        .then(async (f) => {
          if (!phone) throw new Error("PDFs need the phone app's own build");
          const info = await phone.pdfInfo(f.uri);
          setPdf({ uri: f.uri, sizes: info.sizes });
        })
        .catch((e: unknown) => setError(errorText(e)));
      return () => phone?.pdfClose();
    } else if (isText) {
      client.files.read.query({ path: p.path, offset: 0, length: PREVIEW }).then(
        (r) => {
          const bin = atob(r.data);
          const arr = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          setText(new TextDecoder().decode(arr) + (r.eof ? "" : "\n\n… (the first 512 kB)"));
        },
        (e: unknown) => setError(errorText(e)),
      );
    }
  }, [client, p.path, p.name, isImage, isPdf, isText, bytes]);

  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.timing(fade, {
      toValue: chrome ? 1 : 0,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [chrome, fade]);

  const download = () =>
    client &&
    void downloadToPhone(client, {
      name: p.name,
      path: p.path,
      kind: "file",
      size: bytes,
      mtime: 0,
      ...(p.mime ? { mime: p.mime } : {}),
    }).catch((e: unknown) => toast(errorText(e)));

  // A book for Vāgdevī (the reader): it opens PDF and EPUB, onto its shelf, then reads it.
  const isEpub = p.mime === "application/epub+zip" || /\.epub$/i.test(p.name ?? "");
  const forVagdevi = (isPdf || isEpub) && !!phone?.installed(VAGDEVI);
  const [sending, setSending] = useState(false);
  const toVagdevi = async () => {
    if (!client || !phone) return;
    setSending(true);
    try {
      const uri = pdf?.uri ?? (await fetchFile(client, p.path, p.name)).uri;
      await phone.openIn(uri, isPdf ? "application/pdf" : "application/epub+zip", VAGDEVI);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setSending(false);
    }
  };

  const share = async () => {
    if (!client) return;
    try {
      if (pdf)
        await Sharing.shareAsync(pdf.uri, { mimeType: "application/pdf", dialogTitle: p.name });
      else await shareFromLaptop(client, { path: p.path, name: p.name, mime: p.mime || undefined });
    } catch (e) {
      toast(errorText(e));
    }
  };
  const copyPath = () => void Clipboard.setStringAsync(p.path).then(() => toast("Copied the path"));

  const loading = !error && ((isImage && !image) || (isPdf && !pdf) || (isText && text === null));

  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      {/* The file, under everything, the whole screen. */}
      <View style={{ flex: 1, paddingTop: isImage ? 0 : insets.top + 92 }}>
        {image ? (
          <ZoomView
            uri={image.uri}
            aspect={image.aspect}
            rotate
            onTap={() => setChrome((c) => !c)}
          />
        ) : null}
        {pdf ? <PdfPages uri={pdf.uri} sizes={pdf.sizes} bottom={insets.bottom + 20} /> : null}
        {text !== null ? (
          <ScrollView
            style={{ flex: 1, marginHorizontal: 12 }}
            contentContainerStyle={{ padding: 12, paddingBottom: insets.bottom + 24 }}
          >
            <Code text={text} lang={ext} />
          </ScrollView>
        ) : null}
        {!isImage && !isText && !isPdf ? (
          <Panel style={{ margin: 20, padding: 16 }}>
            <Txt size={14} color={k.sub}>
              No preview for this kind of file: download it to open it on the phone.
            </Txt>
          </Panel>
        ) : null}
        {loading ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10 }}>
            <Txt size={13.5} color={k.sub}>
              {isPdf ? "Opening the PDF…" : isImage ? "Loading the picture…" : "Reading…"}
            </Txt>
          </View>
        ) : null}
        {error ? (
          <Txt size={14} color={k.rose} style={{ margin: 20 }}>
            {error}
          </Txt>
        ) : null}
      </View>

      {/* The title and the button float over it; one tap on a picture hides them. */}
      <Animated.View
        pointerEvents={chrome ? "box-none" : "none"}
        style={[StyleSheet.absoluteFill, { opacity: fade }]}
      >
        <SafeAreaView edges={["top"]} style={s.top}>
          <View style={{ paddingHorizontal: 20 }}>
            <Navbar
              back="Files"
              onBack={() => (router.canGoBack() ? router.back() : router.replace("/files"))}
              mid={p.name}
            />
            <Txt size={12.5} color={k.sub} lines={1} style={{ marginBottom: 10 }}>
              {p.path} · {size(bytes)}
            </Txt>
          </View>
        </SafeAreaView>
        <FileActions
          bottom={insets.bottom + 18}
          busy={sending}
          ready={!!client}
          onDownload={download}
          more={[
            ...(forVagdevi
              ? [{ icon: "doc" as const, label: "Add to Vāgdevī", run: () => void toVagdevi() }]
              : []),
            { icon: "send" as const, label: "Share…", run: () => void share() },
            { icon: "clip" as const, label: "Copy the path", run: copyPath },
          ]}
        />
      </Animated.View>
    </View>
  );
}

type Action = { icon: "doc" | "send" | "clip"; label: string; run: () => void };

/**
 * The file's actions, a round button at the bottom right opening a small
 * menu that rises from it: Download to the phone (saved, not shared), Add to
 * Vāgdevī (a book), Share…, Copy the path.
 */
function FileActions({
  bottom,
  busy,
  ready,
  onDownload,
  more,
}: {
  bottom: number;
  busy: boolean;
  ready: boolean;
  onDownload: () => void;
  more: Action[] | null;
}) {
  const [open, setOpen] = useState(false);
  const rise = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(rise, {
      toValue: open ? 1 : 0,
      useNativeDriver: true,
      damping: 18,
      stiffness: 260,
    }).start();
  }, [open, rise]);
  const items: Action[] | null = more
    ? [{ icon: "doc", label: "Download to the phone", run: onDownload }, ...more]
    : null;
  const press = () => {
    void Haptics.selectionAsync().catch(() => undefined);
    if (!items) onDownload();
    else setOpen((o) => !o);
  };
  return (
    <>
      {open ? (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => setOpen(false)}
          accessibilityLabel="Close the menu"
        />
      ) : null}
      {items ? (
        <Animated.View
          pointerEvents={open ? "box-none" : "none"}
          style={[
            s.menu,
            {
              bottom: bottom + 70,
              opacity: rise,
              transform: [
                { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) },
                { scale: rise.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
              ],
            },
          ]}
        >
          {items.map((it, i) => (
            <Pressable
              key={it.label}
              onPress={() => {
                setOpen(false);
                it.run();
              }}
              disabled={!ready || busy}
              accessibilityRole="button"
              style={({ pressed }) => [
                s.item,
                { backgroundColor: pressed ? k.lift : "transparent", opacity: !ready ? 0.5 : 1 },
              ]}
            >
              <Icon name={i === 0 ? "download" : it.icon} size={18} color={k.text} />
              <Txt size={14.5} w="500">
                {it.label}
              </Txt>
            </Pressable>
          ))}
        </Animated.View>
      ) : null}
      <Pressable
        onPress={press}
        disabled={!ready}
        accessibilityRole="button"
        accessibilityLabel={
          items ? (open ? "Close the menu" : "What to do with it") : "Download to the phone"
        }
        accessibilityState={{ expanded: items ? open : undefined, busy }}
        style={({ pressed }) => [
          s.fab,
          { bottom, opacity: !ready ? 0.5 : 1, transform: [{ scale: pressed ? 0.94 : 1 }] },
        ]}
      >
        <Icon name={items ? (open ? "close" : "more") : "download"} size={24} color={k.ink} />
      </Pressable>
    </>
  );
}

/** A PDF's pages, top to bottom, each drawn at the phone's resolution; tap one to zoom it. */
function PdfPages({
  uri,
  sizes,
  bottom,
}: {
  uri: string;
  sizes: { width: number; height: number }[];
  bottom: number;
}) {
  const { width, scale } = useWindowDimensions();
  const pageW = width - 24;
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const seen = useRef(({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
    const first = viewableItems[0]?.index;
    if (typeof first === "number") setAt(first);
  }).current;
  const pages = useMemo(() => sizes.map((sz, i) => ({ i, aspect: sz.width / sz.height })), [sizes]);
  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={pages}
        keyExtractor={(pg) => String(pg.i)}
        contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: bottom, gap: 12 }}
        onViewableItemsChanged={seen}
        viewabilityConfig={{ itemVisiblePercentThreshold: 40 }}
        initialNumToRender={2}
        windowSize={5}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => setOpen(item.i)}
            accessibilityRole="imagebutton"
            accessibilityLabel={`Page ${item.i + 1} of ${sizes.length}. Open to zoom`}
          >
            <PdfPage
              uri={uri}
              index={item.i}
              px={Math.round(pageW * scale)}
              w={pageW}
              aspect={item.aspect}
            />
          </Pressable>
        )}
      />
      <View pointerEvents="none" style={[s.counter, { bottom: bottom + 10 }]}>
        <Txt size={12.5} w="600">
          {at + 1} / {sizes.length}
        </Txt>
      </View>
      {open !== null ? (
        <PageZoom
          uri={uri}
          index={open}
          aspect={pages[open]?.aspect ?? 0.7}
          count={sizes.length}
          onClose={() => setOpen(null)}
          onGo={(i) => setOpen(Math.max(0, Math.min(sizes.length - 1, i)))}
        />
      ) : null}
    </View>
  );
}

function PdfPage({
  uri,
  index,
  px,
  w,
  aspect,
}: {
  uri: string;
  index: number;
  px: number;
  w: number;
  aspect: number;
}) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    phone?.pdfPage(uri, index, px).then(
      (u) => live && setSrc(u),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [uri, index, px]);
  return (
    <View style={[s.page, { width: w, height: w / aspect }]}>
      {src ? (
        <Image
          source={{ uri: src }}
          style={{ width: w, height: w / aspect }}
          resizeMethod="scale"
        />
      ) : (
        <Txt size={12.5} color="#888">
          Page {index + 1}
        </Txt>
      )}
    </View>
  );
}

/** One page full-screen to zoom, drawn three times sharper; ‹ › to the pages around it. */
function PageZoom({
  uri,
  index,
  aspect,
  count,
  onClose,
  onGo,
}: {
  uri: string;
  index: number;
  aspect: number;
  count: number;
  onClose: () => void;
  onGo: (i: number) => void;
}) {
  const { width, scale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [src, setSrc] = useState<{ uri: string; aspect: number } | null>(null);
  const [bar, setBar] = useState(true);
  // The page before stays until the next is drawn: nothing flashes black between them.
  useEffect(() => {
    let live = true;
    phone?.pdfPage(uri, index, Math.round(Math.min(4096, width * scale * 2.5))).then(
      (u) => live && setSrc({ uri: u, aspect }),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [uri, index, width, scale, aspect]);
  return (
    <Modal
      visible
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View style={{ flex: 1, backgroundColor: "#000" }}>
        {src ? (
          <ZoomView
            key={src.uri}
            uri={src.uri}
            aspect={src.aspect}
            // As in Vāgdevī: the right side turns to the next page, the left back, the middle the controls.
            onTap={(where) =>
              where === "right"
                ? onGo(index + 1)
                : where === "left"
                  ? onGo(index - 1)
                  : setBar((b) => !b)
            }
          />
        ) : null}
        <View
          pointerEvents={bar ? "box-none" : "none"}
          style={[s.zoomBar, { top: insets.top + 8, opacity: bar ? 1 : 0 }]}
        >
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Back to the pages"
            style={s.round}
          >
            <Icon name="close" size={20} color={k.text} />
          </Pressable>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable
              onPress={() => onGo(index - 1)}
              disabled={index === 0}
              accessibilityRole="button"
              accessibilityLabel="The page before"
              style={[s.round, { opacity: index === 0 ? 0.4 : 1 }]}
            >
              <Icon name="left" size={20} color={k.text} />
            </Pressable>
            <View style={s.pagePill}>
              <Txt size={13} w="600">
                {index + 1} / {count}
              </Txt>
            </View>
            <Pressable
              onPress={() => onGo(index + 1)}
              disabled={index >= count - 1}
              accessibilityRole="button"
              accessibilityLabel="The page after"
              style={[s.round, { opacity: index >= count - 1 ? 0.4 : 1 }]}
            >
              <Icon name="right" size={20} color={k.text} />
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function Code({ text, lang }: { text: string; lang: string }) {
  const lines = useMemo(() => highlight(text, lang), [text, lang]);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <Text style={{ fontFamily: font.mono, fontSize: 12.5, lineHeight: 19, color: CODE.plain }}>
        {lines.map((spans, y) => {
          let at = 0;
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: the lines of one fixed text
            <Text key={y}>
              {spans.map((sp) => {
                const key = at;
                at += sp.s.length;
                return (
                  <Text key={key} style={{ color: CODE[sp.t] }}>
                    {sp.s}
                  </Text>
                );
              })}
              {y < lines.length - 1 ? "\n" : ""}
            </Text>
          );
        })}
      </Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  top: { backgroundColor: "rgba(0,0,0,0.72)" },
  page: {
    backgroundColor: "#fff",
    borderRadius: 10,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  fab: {
    position: "absolute",
    right: 20,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: k.text,
    alignItems: "center",
    justifyContent: "center",
    elevation: 12,
    shadowColor: "#000",
    shadowOpacity: 0.6,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
  },
  menu: {
    position: "absolute",
    right: 20,
    minWidth: 220,
    padding: 6,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: k.line2,
    backgroundColor: "rgba(20,17,23,0.97)",
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
  },
  counter: {
    position: "absolute",
    alignSelf: "center",
    backgroundColor: "rgba(20,17,23,0.92)",
    borderWidth: 1,
    borderColor: k.line2,
    borderRadius: 99,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  zoomBar: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  round: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(20,17,23,0.92)",
    borderWidth: 1,
    borderColor: k.line2,
    alignItems: "center",
    justifyContent: "center",
  },
  pagePill: {
    height: 42,
    paddingHorizontal: 14,
    borderRadius: 21,
    backgroundColor: "rgba(20,17,23,0.92)",
    borderWidth: 1,
    borderColor: k.line2,
    justifyContent: "center",
  },
});
