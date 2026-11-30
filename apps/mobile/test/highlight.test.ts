import { describe, expect, it } from "vitest";
import { familyOf, highlight } from "../src/core/highlight";

const kinds = (code: string, lang = "") =>
  highlight(code, lang)
    .flat()
    .filter((s) => s.t !== "plain" && s.t !== "punct")
    .map((s) => `${s.t}:${s.s}`);

describe("code colours", () => {
  it("colours TypeScript", () => {
    expect(kinds('const n = parse("x", 42); // why', "ts")).toEqual([
      "kw:const",
      "fn:parse",
      'str:"x"',
      "num:42",
      "com:// why",
    ]);
  });

  it("carries a block comment over lines, and keeps every character", () => {
    const code = "/* one\ntwo */ return Foo";
    const out = highlight(code, "js");
    expect(out.map((l) => l.map((s) => s.s).join("")).join("\n")).toBe(code);
    expect(out[1]?.[0]).toEqual({ t: "com", s: "two */" });
    expect(kinds(code, "js")).toContain("type:Foo");
  });

  it("colours Python, shell, JSON keys and diffs", () => {
    expect(kinds("def f(x):  # hi", "py")).toEqual(["kw:def", "fn:f", "com:# hi"]);
    expect(kinds('echo "$HOME" && cd $dir', "bash")).toEqual([
      "kw:echo",
      'str:"$HOME"',
      "kw:cd",
      "type:$dir",
    ]);
    expect(kinds('{"name": "x", "n": 1}', "json")).toEqual([
      'key:"name"',
      'str:"x"',
      'key:"n"',
      "num:1",
    ]);
    expect(highlight("+added\n-gone\n same", "diff").map((l) => l[0]?.t)).toEqual([
      "add",
      "del",
      "plain",
    ]);
  });

  it("leaves prose alone, and guesses code without a language", () => {
    expect(familyOf("", "just some words")).toBe("none");
    expect(familyOf("", "const x = 1;")).toBe("c");
    expect(familyOf("text", "if (x) {}")).toBe("none");
  });
});
