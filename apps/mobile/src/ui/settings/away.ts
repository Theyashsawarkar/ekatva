/**
 * Whether the laptop can be reached from anywhere (its tunnel), in words:
 * a short label, its colour, and a line saying why. The phone learns the
 * tunnel on the same Wi-Fi, from the laptop's code, or from its mailbox.
 */
import type { LaptopRecord } from "../../core/laptops";

export type AwayTone = "sage" | "amber" | "rose";

export function awayOf(laptop: LaptopRecord | undefined): {
  label: string;
  tone: AwayTone;
  sub: string;
} {
  const away = laptop?.away;
  if (away?.state === "missing")
    return {
      label: "Off",
      tone: "rose",
      sub: `${away.problem ?? "The tunnel isn't installed"} on ${laptop?.name}: same Wi-Fi only`,
    };
  if (away?.state === "starting")
    return { label: "Opening", tone: "amber", sub: `${laptop?.name} is opening its tunnel` };
  if (laptop?.url)
    return {
      label: "Ready",
      tone: "sage",
      sub: "Leave the Wi-Fi and it comes back through the laptop's tunnel",
    };
  return {
    label: "Not yet",
    tone: "amber",
    sub: "Connect once on the same Wi-Fi, or scan the laptop's code",
  };
}
