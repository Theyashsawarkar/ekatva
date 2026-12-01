import type { FileEntry } from "@ekatva/protocol";
import { describe, expect, it } from "vitest";
import { bySort } from "../src/ui/files/sort";

const f = (name: string, mtime: number, size: number, dir = "/d"): FileEntry =>
  ({ name, path: `${dir}/${name}`, kind: "file", size, mtime }) as FileEntry;
const files = [f("b10.txt", 3, 5), f("B2.txt", 1, 50), f("a.txt", 2, 5), f("a.txt", 2, 5, "/c")];
const order = (s: Parameters<typeof bySort>[0]) =>
  [...files].sort((a, b) => bySort(s, a, b)).map((x) => x.path);

describe("Files' sorts", () => {
  it("sorts by name, any case, numbers as numbers, the path breaking ties", () => {
    expect(order("name")).toEqual(["/c/a.txt", "/d/a.txt", "/d/B2.txt", "/d/b10.txt"]);
    expect(order("nameDesc")).toEqual(["/d/b10.txt", "/d/B2.txt", "/c/a.txt", "/d/a.txt"]);
  });

  it("sorts by date and size, stable on ties", () => {
    expect(order("newest")).toEqual(["/d/b10.txt", "/c/a.txt", "/d/a.txt", "/d/B2.txt"]);
    expect(order("oldest")).toEqual(["/d/B2.txt", "/c/a.txt", "/d/a.txt", "/d/b10.txt"]);
    expect(order("size")).toEqual(["/d/B2.txt", "/c/a.txt", "/d/a.txt", "/d/b10.txt"]);
  });
});
