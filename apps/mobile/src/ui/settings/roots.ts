import { useApp, useLink, usePoll } from "../state";

/** How many root requests ended today (null while unknown). */
export function useRootsToday(): number | null {
  const { session } = useApp();
  const link = useLink();
  const client = link.status === "online" ? session?.link.client : null;
  const history = usePoll(() => client?.root.history.query() ?? null, [client], 60_000);
  if (!history.data) return null;
  const today = new Date().toDateString();
  return history.data.filter((h) => new Date(h.at).toDateString() === today).length;
}
