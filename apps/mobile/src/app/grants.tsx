/**
 * Settings → What the laptop may do here: each of the phone's capabilities,
 * on or off. The powerful ones ask for your fingerprint to turn on; every
 * change goes into the action log.
 */
import { CAPABILITIES, type Capability } from "@ekatva/protocol";
import { Item, List, Navbar, Page, Toggle, Txt } from "../ui/lac";
import { PHONE_CAPS } from "../ui/settings/caps";
import { useApp, useLaptop } from "../ui/state";
import { k } from "../ui/theme";

export default function Grants() {
  const app = useApp();
  const { session } = app;
  const laptop = useLaptop();
  const toggle = async (cap: Capability, on: boolean) => {
    if (!laptop || !session) return;
    if (
      on &&
      CAPABILITIES[cap].risk === "high" &&
      !(await app.confirm(`Let ${laptop.name} ${CAPABILITIES[cap].title.toLowerCase()}?`))
    )
      return;
    const grants = on
      ? [...new Set([...laptop.grants, cap])]
      : laptop.grants.filter((g) => g !== cap);
    await session.laptops.update(laptop.key, { grants });
    await session.journal.record({
      actor: { key: "local", name: "you" },
      action: "settings.grants",
      summary: `${laptop.name} may ${on ? "now" : "no longer"}: ${CAPABILITIES[cap].title}`,
      input: { cap, on },
      ok: true,
    });
  };
  const name = laptop?.name ?? "The laptop";
  return (
    <Page>
      <Navbar back="Settings" mid={`What ${name} may do`} />
      <Txt size={14} color={k.sub} style={{ marginBottom: 14, lineHeight: 20 }}>
        What {name} may do on this phone. The powerful ones ask for your fingerprint to turn on.
      </Txt>
      <List inset={16}>
        {PHONE_CAPS.map((cap) => {
          const on = laptop?.grants.includes(cap) ?? false;
          return (
            <Item
              key={cap}
              title={CAPABILITIES[cap].title}
              sub={CAPABILITIES[cap].detail}
              subLines={2}
              onPress={() => void toggle(cap, !on)}
              label={CAPABILITIES[cap].title}
              right={
                <Toggle
                  on={on}
                  onChange={(v) => void toggle(cap, v)}
                  label={CAPABILITIES[cap].title}
                />
              }
            />
          );
        })}
      </List>
    </Page>
  );
}
