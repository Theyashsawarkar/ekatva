/**
 * Files for an agent, from its chat (2026-12-01): a photo from the camera or
 * files from the phone (Android's picker), asked which each time, each uploaded to the
 * laptop at once, piece by piece, into ~/.cache/ekatva/uploads (outside any
 * project, so an agent never commits them), shown as a chip with how far it
 * got; sent with your message, named in full so the agent reads them.
 */
import type { LaptopRouter } from "@ekatva/protocol";
import { UPLOADS } from "@ekatva/protocol";
import type { TRPCClient } from "@trpc/client";
import * as Haptics from "expo-haptics";
import { useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { errorText } from "../errors";
import { Icon } from "../icon";
import { Item, List, Sheet, Txt, toast } from "../lac";
import { pickDocuments, takePhoto } from "../pick";
import { k } from "../theme";
import { eachPiece } from "../transfer";

export interface Attachment {
  key: string;
  name: string;
  size: number;
  /** 0–1 while it uploads. */
  progress: number;
  /** Where it is on the laptop, once uploaded. */
  path: string | null;
  error: string | null;
}

const MAX = 10;
const pad = (n: number) => String(n).padStart(2, "0");
/** "photo 1.jpg" → "photo_1.jpg": a name a shell and an agent read as one word. */
const safe = (name: string) =>
  name
    .replace(/[^\w.-]+/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 120) || "file";

export function useAttachments(client: TRPCClient<LaptopRouter> | null | undefined) {
  const [list, setList] = useState<Attachment[]>([]);
  const live = useRef(new Set<string>());
  /** Where each upload goes on the laptop (to remove it again when its chip is). */
  const targets = useRef(new Map<string, string>());
  const set = (key: string, change: Partial<Attachment>) =>
    setList((all) => all.map((a) => (a.key === key ? { ...a, ...change } : a)));

  /** From the camera ("camera") or the phone's files ("files"). */
  const pick = async (from: "camera" | "files") => {
    if (!client) return toast("The laptop isn't connected");
    if (from === "camera" && list.length >= MAX)
      return toast(`At most ${MAX} files in one message`);
    let r: Awaited<ReturnType<typeof takePhoto>> | Awaited<ReturnType<typeof pickDocuments>>;
    try {
      r = from === "camera" ? await takePhoto() : await pickDocuments(true);
    } catch (e) {
      return toast(errorText(e));
    }
    if (r.canceled) return;
    const room = MAX - list.length;
    if (r.assets.length > room) toast(`At most ${MAX} files in one message`);
    void Haptics.selectionAsync().catch(() => undefined);
    const d = new Date();
    const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    for (const asset of r.assets.slice(0, Math.max(0, room))) {
      const key = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      const name = asset.name || "file";
      const target = `${UPLOADS}/${day}/${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${key.slice(-5)}-${safe(name)}`;
      setList((all) => [
        ...all,
        { key, name, size: asset.size ?? 0, progress: 0, path: null, error: null },
      ]);
      live.current.add(key);
      targets.current.set(key, target);
      void (async () => {
        try {
          await eachPiece(asset.uri, async (data, offset, size) => {
            if (!live.current.has(key)) throw new Error("removed");
            await client.files.write.mutate({
              path: target,
              data,
              mode: offset === 0 ? "create" : "append",
            });
            set(key, { progress: size ? Math.min(1, (offset + (data.length * 3) / 4) / size) : 1 });
          });
          if (live.current.has(key)) set(key, { progress: 1, path: target });
        } catch (e) {
          if (live.current.has(key)) set(key, { error: errorText(e) });
          // Removed while it uploaded: what got there goes too.
          else void client.files.remove.mutate({ path: target }).catch(() => undefined);
        }
      })();
    }
  };

  const remove = (key: string) => {
    live.current.delete(key);
    // Already uploaded: not sent with the message, so not left on the laptop.
    const target = targets.current.get(key);
    targets.current.delete(key);
    if (target && list.find((a) => a.key === key)?.path)
      void client?.files.remove.mutate({ path: target }).catch(() => undefined);
    setList((all) => all.filter((a) => a.key !== key));
  };

  /** After sending: the files stay on the laptop (the agent was given them). */
  const clear = () => {
    live.current.clear();
    targets.current.clear();
    setList([]);
  };

  return {
    list,
    pick,
    remove,
    clear,
    /** Still uploading: Send waits. */
    busy: list.some((a) => !a.path && !a.error),
    /** Uploaded, ready to name in the message. */
    paths: list.filter((a) => a.path).map((a) => a.path as string),
  };
}

/** The files waiting to go, above the message box. */
export function AttachmentChips({
  list,
  onRemove,
}: {
  list: Attachment[];
  onRemove: (key: string) => void;
}) {
  if (!list.length) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8 }}
    >
      {list.map((a) => {
        const done = !!a.path;
        const pct = Math.round(a.progress * 100);
        return (
          <View
            key={a.key}
            accessibilityLabel={`${a.name}: ${a.error ? `couldn't upload, ${a.error}` : done ? "uploaded" : `uploading, ${pct}%`}`}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              maxWidth: 240,
              borderWidth: 1,
              borderColor: a.error ? `${k.rose}80` : k.line2,
              borderRadius: 16,
              paddingLeft: 10,
              paddingRight: 6,
              paddingVertical: 6,
              backgroundColor: k.ink2,
              overflow: "hidden",
            }}
          >
            {!done && !a.error ? (
              <View
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  bottom: 0,
                  width: `${pct}%`,
                  backgroundColor: k.lift,
                }}
              />
            ) : null}
            <Icon
              name={a.error ? "warn" : done ? "check" : "up"}
              size={14}
              color={a.error ? k.rose : done ? k.sage : k.sub}
            />
            <View style={{ flexShrink: 1 }}>
              <Txt size={12.5} w="600" lines={1}>
                {a.name}
              </Txt>
              <Txt size={11} color={a.error ? k.rose : k.sub} lines={1}>
                {a.error ? "Couldn't upload" : done ? "Ready" : `${pct}%`}
              </Txt>
            </View>
            <Pressable
              onPress={() => onRemove(a.key)}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${a.name}`}
              hitSlop={8}
              style={{ padding: 4 }}
            >
              <Icon name="close" size={14} color={k.sub} />
            </Pressable>
          </View>
        );
      })}
    </ScrollView>
  );
}

/** Where the files come from: the camera or the phone's storage. */
export function AttachSheet({
  onPick,
  onClose,
}: {
  onPick: (from: "camera" | "files") => void;
  onClose: () => void;
}) {
  const choose = (from: "camera" | "files") => {
    onClose();
    onPick(from);
  };
  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 40 }]}>
      <Sheet title="Attach" onClose={onClose}>
        <List>
          <Item
            glyph="camera"
            title="Camera"
            sub="Take a photo"
            onPress={() => choose("camera")}
            label="Take a photo with the camera"
          />
          <Item
            glyph="folder"
            title="Files"
            sub="Pictures, documents, anything on the phone"
            onPress={() => choose("files")}
            label="Choose files from the phone"
          />
        </List>
      </Sheet>
    </View>
  );
}
