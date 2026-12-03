/**
 * The Apps page's "On their way" (2026-12-03): every app the laptop is
 * sending, in the order it installs them, each with its ring and bar; one
 * that failed stays here with Try again and Dismiss. Being on the Apps page
 * counts as seeing how they ended, so the strip (install-progress.tsx)
 * leaves them be.
 */
import { usePathname } from "expo-router";
import { useEffect } from "react";
import { View } from "react-native";
import { errorText } from "./errors";
import { Ring, stageLine, useInstalls } from "./install-progress";
import { H2, List, Pill, Txt, toast } from "./lac";
import { k } from "./theme";

export function Installs() {
  const { jobs, packages } = useInstalls();
  const here = usePathname() === "/apps";
  // an install that ends while you're here counts as seen
  const unseen = jobs.filter((j) => (j.stage === "done" || j.stage === "failed") && !j.seen).length;
  useEffect(() => {
    if (here && unseen) packages?.acknowledge();
  }, [here, unseen, packages]);
  if (!jobs.length || !packages) return null;
  return (
    <View style={{ marginTop: 14 }}>
      <H2>On their way</H2>
      <List>
        {jobs.map((j) => {
          const frac =
            j.stage === "downloading" && j.size ? j.got / j.size : j.stage === "queued" ? 0 : 1;
          const bad = j.stage === "failed";
          const ok = j.stage === "done";
          return (
            <View key={j.id} style={{ padding: 14, gap: 10 }} accessibilityLiveRegion="polite">
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Ring j={j} size={46} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt w="600" size={15} lines={1}>
                    {j.label}{" "}
                    <Txt size={12.5} color={k.sub}>
                      {j.versionName}
                    </Txt>
                  </Txt>
                  <Txt
                    size={12.5}
                    lines={2}
                    color={bad ? k.rose : ok ? k.sage : j.stage === "queued" ? k.amber : k.sub}
                  >
                    {stageLine(j)}
                  </Txt>
                  <Txt size={11.5} color={k.mute} lines={1}>
                    from {j.from}
                  </Txt>
                </View>
              </View>
              {j.stage === "downloading" || j.stage === "installing" || j.stage === "queued" ? (
                <View
                  style={{
                    height: 4,
                    borderRadius: 2,
                    backgroundColor: k.lift,
                    overflow: "hidden",
                  }}
                >
                  <View
                    style={{
                      width: `${Math.round(frac * 100)}%`,
                      height: 4,
                      borderRadius: 2,
                      backgroundColor: j.stage === "queued" ? k.amber : k.text,
                      opacity: j.stage === "installing" ? 0.5 : 1,
                    }}
                  />
                </View>
              ) : null}
              {bad || ok ? (
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {bad ? (
                    <Pill
                      label="Try again"
                      tone="amber"
                      onPress={() =>
                        void packages.retry(j.id).catch((e: unknown) => toast(errorText(e)))
                      }
                    />
                  ) : null}
                  <Pill label="Dismiss" tone="ghost" onPress={() => packages.dismiss(j.id)} />
                </View>
              ) : null}
            </View>
          );
        })}
      </List>
    </View>
  );
}
