/** How a waiting root request is named on Agents and Home (the review says the rest). */
import type { RootRequest } from "@ekatva/protocol";

export const ROOT_EXPIRES_MS = 10 * 60_000;

const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** "Claude Code wants root", "… wants admin rights", "… wants to run 2 commands as you". */
export function rootTitle(r: RootRequest): string {
  if (r.via === "polkit") return `${r.requester} wants admin rights`;
  const n = r.commands.length;
  if (r.commands.some((c) => c.as !== "user")) return `${r.requester} wants root`;
  return `${r.requester} wants to run ${n === 1 ? "a command" : `${n} commands`} as you`;
}

/** Where it stands: the counts and the time left, or who's answering, or the run. */
export function rootSub(r: RootRequest, now: number, laptop: string): string {
  if (r.state === "checking" && r.by === "laptop") return `Being answered on ${laptop}`;
  if (r.state === "checking") return `Checking the password on ${laptop}…`;
  if (r.state === "running") {
    const all = r.results.filter((x) => x.state !== "skipped").length;
    const done = r.results.filter((x) => x.state === "ok" || x.state === "failed").length;
    return `${r.by === "laptop" ? `Answered on ${laptop}` : "Running"} · ${done} of ${all} done`;
  }
  const n = r.commands.length;
  const root = r.commands.filter((c) => c.as !== "user").length;
  const counts =
    r.via === "polkit"
      ? "Admin rights"
      : `${n} command${n === 1 ? "" : "s"}${root && root < n ? ` · ${root} as root` : ""}`;
  const wrong = r.state === "wrong" ? ` · wrong password ${r.attempts} of 3` : "";
  return `${counts}${wrong} · ${clock(r.at + ROOT_EXPIRES_MS - now)} left`;
}
