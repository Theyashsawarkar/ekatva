/**
 * How Files sorts a folder (the Dropdown beside its count): by name either
 * way, newest or oldest, or biggest; the path breaks ties, so the order is
 * the same every time. Folders come first (files.tsx).
 */
import type { FileEntry } from "@ekatva/protocol";
import type { IconName } from "../icon";

export type FileSort = "name" | "nameDesc" | "newest" | "oldest" | "size";
export const FILE_SORTS: { value: FileSort; label: string; icon: IconName }[] = [
  { value: "name", label: "Name A–Z", icon: "down" },
  { value: "nameDesc", label: "Name Z–A", icon: "up" },
  { value: "newest", label: "Newest", icon: "clock" },
  { value: "oldest", label: "Oldest", icon: "clock" },
  { value: "size", label: "Biggest", icon: "folder" },
];
const byName = (a: FileEntry, b: FileEntry) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });
/** One sort, the path breaking ties (the same order every time). */
export function bySort(sort: FileSort, a: FileEntry, b: FileEntry): number {
  const d =
    sort === "name"
      ? byName(a, b)
      : sort === "nameDesc"
        ? byName(b, a)
        : sort === "newest"
          ? b.mtime - a.mtime
          : sort === "oldest"
            ? a.mtime - b.mtime
            : b.size - a.size;
  return d || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}
