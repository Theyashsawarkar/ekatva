/**
 * What an APK is, read on the laptop without the Android SDK: its
 * AndroidManifest.xml, taken out of the zip and decoded from Android's binary
 * XML (package, versionCode, versionName, the label when it's written in).
 * The label is often a reference to a string resource; `aapt2` (when the SDK
 * is there) reads it properly, else the package's last part stands in.
 */
import { execFile } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { open } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";

export interface ApkManifest {
  package: string;
  versionCode: number;
  versionName: string;
  /** null when the manifest names a resource (aapt2 or the package stands in). */
  label: string | null;
}

/** One file out of a zip, by name (its central directory, then its data). */
export async function zipEntry(path: string, want: string): Promise<Buffer | null> {
  const f = await open(path, "r");
  try {
    const size = (await f.stat()).size;
    // The end of central directory record: within the last 64 KiB + 22 bytes.
    const tail = Math.min(size, 65_557);
    const end = Buffer.alloc(tail);
    await f.read(end, 0, tail, size - tail);
    let eocd = -1;
    for (let i = tail - 22; i >= 0; i--)
      if (end.readUInt32LE(i) === 0x06054b50) {
        eocd = i;
        break;
      }
    if (eocd < 0) throw new Error("not a zip (no central directory)");
    const count = end.readUInt16LE(eocd + 10);
    const cdSize = end.readUInt32LE(eocd + 12);
    const cdOffset = end.readUInt32LE(eocd + 16);
    const cd = Buffer.alloc(cdSize);
    await f.read(cd, 0, cdSize, cdOffset);
    for (let p = 0, n = 0; n < count && p + 46 <= cd.length; n++) {
      if (cd.readUInt32LE(p) !== 0x02014b50) break;
      const method = cd.readUInt16LE(p + 10);
      const compSize = cd.readUInt32LE(p + 20);
      const nameLen = cd.readUInt16LE(p + 28);
      const extraLen = cd.readUInt16LE(p + 30);
      const commentLen = cd.readUInt16LE(p + 32);
      const local = cd.readUInt32LE(p + 42);
      const name = cd.toString("utf8", p + 46, p + 46 + nameLen);
      if (name === want) {
        const lh = Buffer.alloc(30);
        await f.read(lh, 0, 30, local);
        const start = local + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28);
        const data = Buffer.alloc(compSize);
        await f.read(data, 0, compSize, start);
        if (method === 0) return data;
        if (method === 8) return inflateRawSync(data);
        throw new Error(`${want} is compressed in a way this can't read (${method})`);
      }
      p += 46 + nameLen + extraLen + commentLen;
    }
    return null;
  } finally {
    await f.close();
  }
}

// Android's attribute resource ids (android.R.attr).
const ATTR = { label: 0x01010001, versionCode: 0x0101021b, versionName: 0x0101021c };

/** Decodes the manifest's binary XML: the <manifest> and <application> attributes it needs. */
export function decodeManifest(x: Buffer): ApkManifest {
  if (x.readUInt16LE(0) !== 0x0003) throw new Error("not Android binary XML");
  let strings: string[] = [];
  let ids: number[] = [];
  const out: ApkManifest = { package: "", versionCode: 0, versionName: "", label: null };
  for (let p = x.readUInt16LE(2); p + 8 <= x.length; ) {
    const type = x.readUInt16LE(p);
    const size = x.readUInt32LE(p + 4);
    if (size < 8) break;
    if (type === 0x0001) strings = stringPool(x, p);
    else if (type === 0x0180)
      ids = Array.from({ length: (size - 8) / 4 }, (_, i) => x.readUInt32LE(p + 8 + i * 4));
    else if (type === 0x0102) {
      const name = strings[x.readUInt32LE(p + 20)] ?? "";
      if (name === "manifest" || name === "application") {
        const attrStart = x.readUInt16LE(p + 24);
        const attrSize = x.readUInt16LE(p + 26);
        const attrCount = x.readUInt16LE(p + 28);
        for (let i = 0; i < attrCount; i++) {
          const a = p + 16 + attrStart + i * attrSize;
          const nameIdx = x.readUInt32LE(a + 4);
          const aname = strings[nameIdx] ?? "";
          const resId = ids[nameIdx] ?? 0;
          const raw = x.readInt32LE(a + 8);
          const dataType = x.readUInt8(a + 15);
          const data = x.readUInt32LE(a + 16);
          const str = dataType === 0x03 ? (strings[raw >= 0 ? raw : data] ?? "") : null;
          if (name === "manifest" && aname === "package" && str !== null) out.package = str;
          if (name === "manifest" && (resId === ATTR.versionCode || aname === "versionCode"))
            out.versionCode = dataType === 0x03 ? Number(str) || 0 : data;
          if (name === "manifest" && (resId === ATTR.versionName || aname === "versionName"))
            out.versionName = str ?? String(data);
          if (name === "application" && (resId === ATTR.label || aname === "label") && str)
            out.label = str;
        }
      }
    }
    p += size;
  }
  if (!out.package) throw new Error("the manifest names no package");
  return out;
}

function stringPool(x: Buffer, p: number): string[] {
  const count = x.readUInt32LE(p + 8);
  const utf8 = (x.readUInt32LE(p + 16) & 0x100) !== 0;
  const start = p + x.readUInt32LE(p + 20);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    let o = start + x.readUInt32LE(p + 28 + i * 4);
    if (utf8) {
      // The length in UTF-16 units, then in bytes (each one or two bytes).
      o += (x.readUInt8(o) & 0x80) !== 0 ? 2 : 1;
      let len = x.readUInt8(o);
      if (len & 0x80) {
        len = ((len & 0x7f) << 8) | x.readUInt8(o + 1);
        o += 2;
      } else o += 1;
      out.push(x.toString("utf8", o, o + len));
    } else {
      let len = x.readUInt16LE(o);
      if (len & 0x8000) {
        len = ((len & 0x7fff) << 16) | x.readUInt16LE(o + 2);
        o += 4;
      } else o += 2;
      out.push(x.toString("utf16le", o, o + len * 2));
    }
  }
  return out;
}

/** The SDK's aapt2, if it's installed (for a label kept in the app's resources). */
function aapt2(): string | null {
  const sdk = process.env.ANDROID_HOME || join(homedir(), "Android/Sdk");
  const tools = join(sdk, "build-tools");
  if (!existsSync(tools)) return null;
  const versions = readdirSync(tools).sort().reverse();
  for (const v of versions) if (existsSync(join(tools, v, "aapt2"))) return join(tools, v, "aapt2");
  return null;
}

const labelFromAapt = (bin: string, path: string) =>
  new Promise<string | null>((resolve) => {
    execFile(
      bin,
      ["dump", "badging", path],
      { timeout: 15_000, maxBuffer: 8 * 1024 * 1024 },
      (err, out) => {
        if (err) return resolve(null);
        const m = /application-label:'([^']*)'/.exec(String(out));
        resolve(m?.[1] || null);
      },
    );
  });

/** What an APK is: its manifest, and its name for people. */
export async function readApk(path: string): Promise<ApkManifest & { label: string }> {
  const xml = await zipEntry(path, "AndroidManifest.xml");
  if (!xml) throw new Error("not an APK (no AndroidManifest.xml)");
  const m = decodeManifest(xml);
  const bin = m.label ? null : aapt2();
  const label =
    m.label ??
    (bin ? await labelFromAapt(bin, path) : null) ??
    m.package.split(".").pop() ??
    m.package;
  return { ...m, label };
}

const run = (bin: string, args: string[]) =>
  new Promise<string | null>((resolve) => {
    execFile(bin, args, { timeout: 15_000, maxBuffer: 32 * 1024 * 1024 }, (err, out) =>
      resolve(err ? null : String(out)),
    );
  });

/**
 * Picks the app's launcher icon out of `aapt2 dump badging` and
 * `dump resources`: the largest ready-drawn picture of the icon resource (an
 * adaptive icon's XML has none; its mipmap keeps a drawn one per density for
 * older Androids), else the largest picture named in badging.
 */
export function iconFile(badging: string, resources: string): string | null {
  const icon = /application: [^\n]*icon='([^']+)'/.exec(badging)?.[1];
  const pic = (f: string) => /\.(png|webp)$/i.test(f);
  if (icon && pic(icon)) return icon;
  if (icon) {
    // The resource whose files include the icon: its drawn densities, largest last.
    const blocks = resources.split(/\n(?=\s*resource 0x)/);
    const block = blocks.find((b) => b.includes(`(file) ${icon}`));
    const order = ["mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"];
    let best: { f: string; d: number } | null = null;
    for (const m of block?.matchAll(/\((\w+)(?:-v\d+)?\) \(file\) (\S+)/g) ?? []) {
      const d = order.indexOf(m[1] ?? "");
      const f = m[2] ?? "";
      if (d >= 0 && pic(f) && (!best || d > best.d)) best = { f, d };
    }
    if (best) return best.f;
  }
  let best: { f: string; d: number } | null = null;
  for (const m of badging.matchAll(/application-icon-(\d+):'([^']+)'/g)) {
    const d = Number(m[1]);
    const f = m[2] ?? "";
    if (d < 65534 && pic(f) && (!best || d > best.d)) best = { f, d };
  }
  return best?.f ?? null;
}

/** The app's icon as a data URL (PNG or WebP), or null (no SDK, or none drawn). */
export async function apkIcon(path: string): Promise<string | null> {
  const bin = aapt2();
  if (!bin) return null;
  const [badging, resources] = await Promise.all([
    run(bin, ["dump", "badging", path]),
    run(bin, ["dump", "resources", path]),
  ]);
  if (!badging) return null;
  const file = iconFile(badging, resources ?? "");
  if (!file) return null;
  const bytes = await zipEntry(path, file).catch(() => null);
  if (!bytes?.length) return null;
  // By its bytes, not its name (shrunk builds keep PNGs in .webp files).
  const type = bytes.subarray(0, 4).toString("latin1") === "RIFF" ? "image/webp" : "image/png";
  return `data:${type};base64,${bytes.toString("base64")}`;
}
