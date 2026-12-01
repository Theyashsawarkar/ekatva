/**
 * Restarting or powering off the laptop from the phone, through ekatva-link
 * (it answers whether or not anyone is logged in; the link checks the power
 * grant). Always asks first: your fingerprint, as for every risky action.
 */
import type { Session } from "../core/session";
import { errorText } from "./errors";
import { toast } from "./lac";

export type PowerAction = "reboot" | "poweroff";

export function askPower(
  session: Session | null | undefined,
  confirm: (reason: string) => Promise<boolean>,
  name: string,
  what: PowerAction,
): void {
  void confirm(what === "reboot" ? `Restart ${name}?` : `Power off ${name}?`).then(async (ok) => {
    if (!ok || !session) return;
    try {
      await session.link.askLink(what);
      toast(what === "reboot" ? `${name} is restarting` : `${name} is powering off`);
    } catch (e) {
      toast(errorText(e));
    }
  });
}
