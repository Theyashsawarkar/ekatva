/** What the laptop may be allowed to do on this phone: the phone's capabilities. */
import { CAPABILITIES, type Capability } from "@ekatva/protocol";

export const PHONE_CAPS = (Object.keys(CAPABILITIES) as Capability[]).filter(
  (c) => CAPABILITIES[c].side === "phone",
);
