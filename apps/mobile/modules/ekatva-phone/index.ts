/**
 * The phone's native side (android/…/EkatvaPhoneModule.kt), typed. Null
 * when the build doesn't have it (Expo Go, tests): callers then say so.
 */
import { requireOptionalNativeModule } from "expo";

export interface CallRecord {
  id: string;
  number: string;
  contact: string | null;
  kind: "in" | "out" | "missed" | "declined";
  at: number;
  seconds: number;
}
export interface CallEvent {
  state: "ringing" | "active" | "ended";
  number: string;
  contact: string | null;
}
export interface SmsEvent {
  from: string;
  contact: string | null;
  text: string;
  at: number;
}
export interface NotificationEvent {
  id: string;
  app: string;
  title: string;
  text: string;
  actions: string[];
  /** The action that takes typed text, if any. */
  reply: number | null;
  removed: boolean;
  /** An app's call (WhatsApp voice or video…), ringing or going on. */
  call?: boolean;
  callState?: "ringing" | "active" | null;
  video?: boolean;
  callButtons?: ("answer" | "decline" | "hangup")[];
  /** The app's package, its icon and the notification's picture (PNG, base64). */
  package?: string;
  icon?: string;
  picture?: string;
}
/** Shared from another app: text or links, and files copied into the app's cache. */
export interface Shared {
  text: string | null;
  files: { uri: string; name: string; size: number }[];
}
export interface SmsMessage {
  id: string;
  thread: string;
  from: string;
  contact: string | null;
  text: string;
  at: number;
  mine: boolean;
}

/** The phone's storage, and what fills it by kind (StorageKinds.kt). */
export interface PhoneStorage {
  total: number;
  free: number;
  /** Where the shared storage starts (/storage/emulated/0): Files' "~". */
  root: string;
  kinds: {
    kind: "pictures" | "videos" | "music" | "apks" | "archives" | "docs";
    bytes: number;
    count: number;
    top: { path: string; name: string; size: number }[];
  }[];
  /** The newest files, newest first (`at`: ms). */
  recent?: { path: string; name: string; size: number; at: number }[];
  /** No all-files access: the kinds and recent files can't be read (older builds: absent). */
  limited?: boolean;
}

interface Native {
  /** Reads a QR code with Google's code scanner (Play services); rejects E_CANCELLED if closed. */
  scanQr(): Promise<string>;
  status(): {
    admin: boolean;
    notifications: boolean;
    allFiles: boolean;
    calls: boolean;
    sms: boolean;
    /** May change Do Not Disturb (ringing gets through "total silence"). */
    dnd: boolean;
    /** Exempt from the battery saver: calls and texts get through with the screen off. */
    background: boolean;
    /** May switch light and dark (WRITE_SECURE_SETTINGS, granted once over USB). */
    appearance: boolean;
  };
  requestAdmin(): void;
  openNotificationAccess(): void;
  requestAllFiles(): void;
  requestBackground(): void;
  lock(): void;
  /** Rings until stopped (`from`: who's asking, on the notification). */
  ring(from: string): void;
  stopRinging(): void;
  ringing(): boolean;
  /** A folder's entries in one call (sizes in bytes, times in ms). */
  listDir(path: string): Promise<{ name: string; isDir: boolean; size: number; mtime: number }[]>;
  openDndAccess(): void;
  /** The system's light or dark mode; switching needs WRITE_SECURE_SETTINGS (granted over USB). */
  appearance(): { mode: "light" | "dark"; settable: boolean; why: string | null };
  /** Rejects with E_NEEDS_GRANT without that permission; resolves with the mode now. */
  setAppearance(dark: boolean): Promise<"light" | "dark">;
  dismissNotification(key: string): boolean;
  notificationAction(key: string, index: number, reply: string | null): boolean;
  showLaptopNotification(
    id: string,
    app: string,
    title: string,
    text: string,
    icon: string | null,
    picture: string | null,
    urgency: number | null,
  ): void;
  closeLaptopNotification(id: string): void;
  /** An install's notification, updated in place (Installer.progress): a bar while `ongoing`. */
  installProgress(
    key: string,
    title: string,
    text: string,
    max: number,
    now: number,
    ongoing: boolean,
  ): void;
  installProgressClose(key: string): void;
  /** Reloads the app's JS in place (the phone switched light or dark). */
  reloadApp(): void;
  /** A PDF (a file: uri): its pages and each page's size in points. */
  pdfInfo(uri: string): Promise<{ pages: number; sizes: { width: number; height: number }[] }>;
  /** Page `index` drawn `width` pixels wide, on white: a file: uri to its PNG. */
  pdfPage(uri: string, index: number, width: number): Promise<string>;
  /** Lets go of the open PDF. */
  pdfClose(): void;
  /** Saves a cached file where the phone keeps such things (Pictures/ekatva for a picture, else Download/ekatva): where it went. */
  saveToPhone(uri: string, name: string, mime: string): Promise<string>;
  /** Apps from the laptop (Installer.kt). */
  apkInfo(path: string): Promise<{
    package: string;
    label: string;
    versionName: string;
    versionCode: number;
    cert: string;
    /** The file's SHA-256, hex (older builds: absent). */
    sha256?: string;
  }>;
  appInstalled(pkg: string): { versionName: string; versionCode: number; cert: string } | null;
  installApk(
    path: string,
    label: string,
  ): Promise<{ ok: boolean; cancelled: boolean; message: string }>;
  uninstallApp(
    pkg: string,
    label: string,
  ): Promise<{ ok: boolean; cancelled: boolean; message: string }>;
  openApp(pkg: string): Promise<void>;
  /** Another app's launcher icon, a PNG (base64) `px` pixels square; null when it isn't installed. */
  appIcon(pkg: string, px: number): Promise<string | null>;
  /** The phone's storage (bytes) and what fills it, by kind, with each kind's biggest files. */
  storageKinds(): Promise<PhoneStorage>;
  appLogs(
    pkg: string,
    lines: number,
    crashes: boolean,
  ): Promise<{ text: string; complete: boolean }>;
  packageName(): string;
  /** Whether an app (one this app names in its manifest) is on the phone. */
  installed(pkg: string): boolean;
  /** Opens a file (a file: uri in the cache) with that app, which may read it. */
  openIn(uri: string, mime: string, pkg: string): Promise<void>;
  /** The vault (VaultKey.kt): sealed text behind the fingerprint or the screen lock. */
  vaultExists(): boolean;
  vaultWipe(): void;
  /** Rejects with code E_CANCELLED (you backed out) or E_KEY_GONE (the screen lock went). */
  vaultSeal(text: string, title: string): Promise<void>;
  vaultOpen(title: string): Promise<string | null>;
  /** What the app was opened to share ("Share → ekatva"), once; null when nothing. */
  takeShared(): Shared | null;
  startLink(text: string): void;
  stopLink(): void;
  dial(number: string): void;
  answer(): void;
  hangUp(): void;
  watchCalls(): void;
  callLog(limit: number): CallRecord[];
  smsThreads(limit: number): { thread: string; contact: string | null; last: SmsMessage }[];
  smsRead(thread: string, limit: number): SmsMessage[];
  smsSend(to: string, text: string): void;
  watchSms(): void;
  /** Listens for the laptop's beacons on UDP `port`, datagrams of exactly `size` bytes. */
  listenBeacons(port: number, size: number): void;
  stopBeacons(): void;
  addListener(event: "onCall", cb: (e: CallEvent) => void): { remove(): void };
  addListener(event: "onSms", cb: (e: SmsEvent) => void): { remove(): void };
  addListener(event: "onNotification", cb: (e: NotificationEvent) => void): { remove(): void };
  addListener(event: "onRing", cb: (e: { ringing: boolean }) => void): { remove(): void };
  addListener(event: "onShare", cb: (e: Shared) => void): { remove(): void };
  addListener(
    event: "onLaptopNotificationDismissed",
    cb: (e: { id: string }) => void,
  ): {
    remove(): void;
  };
  /** Another Vayu app on the phone (AppBridge.kt): its hello, a call, an event, a reply, or bye. */
  addListener(
    event: "onApp",
    cb: (e: {
      kind: "hello" | "call" | "emit" | "status" | "reply" | "bye";
      package: string;
      cert?: string;
      status?: "allowed" | "pending" | "denied" | "refused";
      json?: string;
    }) => void,
  ): { remove(): void };
  /** `data`: unpadded base64url. */
  addListener(
    event: "onBeacon",
    cb: (e: { from: string; data: string }) => void,
  ): {
    remove(): void;
  };
  /** To an app: "welcome", "result" or "incoming". */
  appSend(pkg: string, what: "welcome" | "result" | "incoming", json: string): void;
  appDecide(pkg: string, cert: string, id: string, name: string, allow: boolean): void;
  appApprovals(): {
    package: string;
    cert: string;
    id: string;
    name: string;
    state: "allowed" | "denied";
    at?: number;
  }[];
  appRevoke(pkg: string): void;
  appReady(): void;
}

export const phone = requireOptionalNativeModule<Native>("EkatvaPhone");
