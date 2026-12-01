/** The laptops this phone is paired with, and what each may do here. */
import { CAPABILITIES, type Capability } from "@ekatva/protocol";
import type { KV } from "./kv";

export interface LaptopRecord {
  key: string;
  name: string;
  lan: string[];
  url: string | null;
  /**
   * An address you set on this phone ("ekatva-tunnel.example.dev"): used in
   * place of the one the laptop says, until you clear it.
   */
  custom?: string | null;
  /** The laptop's tunnel when last told (link.watch): for "reachable from anywhere". */
  away?: {
    state: "off" | "starting" | "up" | "missing";
    kind: string;
    problem: string | null;
    at: number;
  };
  pairedAt: number;
  lastSeen: number | null;
  /** What this laptop may do on the phone (phone.* capabilities). */
  grants: Capability[];
}

const KEY = "ekatva.laptops";

/** Where to reach a laptop from anywhere: the address you set here, else its own. */
export const tunnelOf = (l: LaptopRecord): string | null =>
  l.custom ? `wss://${l.custom}` : l.url;

/** Everything a laptop may be allowed to do on the phone. */
export const PHONE_ALL: Capability[] = (Object.keys(CAPABILITIES) as Capability[]).filter(
  (c) => CAPABILITIES[c].side === "phone",
);

/**
 * What a newly paired laptop may do on the phone unless you allow more when
 * pairing (2026-12-01, the pentest: a laptop you were tricked into pairing
 * must not read your messages at once): the low-risk things only. Messages,
 * calls, files, notifications, the clipboard, installing apps and the apps'
 * logs are yours to switch on, then or later (Settings → Permissions).
 */
export const PHONE_DEFAULT: Capability[] = PHONE_ALL.filter(
  (c) => CAPABILITIES[c].risk === "low" || c === "phone.share" || c === "phone.journal",
);

export class Laptops {
  private list: LaptopRecord[] = [];
  private listeners = new Set<() => void>();

  constructor(private readonly kv: KV) {}

  async load(): Promise<void> {
    const raw = await this.kv.get(KEY);
    this.list = raw ? JSON.parse(raw) : [];
  }

  all(): LaptopRecord[] {
    return this.list.map((l) => ({ ...l, lan: [...l.lan], grants: [...l.grants] }));
  }

  get(key: string): LaptopRecord | undefined {
    return this.list.find((l) => l.key === key);
  }

  /** The one to connect to: the most recently seen. */
  current(): LaptopRecord | undefined {
    return [...this.list].sort(
      (a, b) => (b.lastSeen ?? b.pairedAt) - (a.lastSeen ?? a.pairedAt),
    )[0];
  }

  grantsOf(key: string): { has(c: Capability): boolean } {
    return { has: (c) => this.get(key)?.grants.includes(c) ?? false };
  }

  async put(l: LaptopRecord): Promise<void> {
    const i = this.list.findIndex((x) => x.key === l.key);
    if (i >= 0) this.list[i] = l;
    else this.list.push(l);
    await this.save();
  }

  async update(key: string, change: Partial<LaptopRecord>): Promise<void> {
    const l = this.get(key);
    if (l) await this.put({ ...l, ...change });
  }

  async remove(key: string): Promise<void> {
    this.list = this.list.filter((l) => l.key !== key);
    await this.save();
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private async save(): Promise<void> {
    await this.kv.set(KEY, JSON.stringify(this.list));
    for (const cb of this.listeners) cb();
  }
}
