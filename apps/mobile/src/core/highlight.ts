/**
 * Syntax colours for code in an agent's replies, without a library: a small
 * tokenizer per family of languages (C-like: JS/TS, Rust, Go, Java, C, Swift,
 * Kotlin…; Python; shell; JSON; YAML/TOML; diff). Good enough to read code at
 * a glance: comments, strings, numbers, keywords, types, function names. An
 * unknown language gets the C-like rules when it looks like code, else none.
 */
export type Tok =
  | "plain"
  | "kw"
  | "str"
  | "com"
  | "num"
  | "fn"
  | "type"
  | "punct"
  | "add"
  | "del"
  | "key";
export type Span = { t: Tok; s: string };

const C_KW =
  "abstract as async await break case catch class const continue default defer delete do else enum export extends false final finally fn for from func go if impl implements import in instanceof interface let loop match mod module mut new nil null of override package private protected pub public readonly return self static struct super switch this throw true try type typeof undefined use val var void where while with yield";
const PY_KW =
  "and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return self True try while with yield match case";
const SH_KW =
  "if then else elif fi for while until do done case esac in function return local export readonly set unset shift exit break continue source alias sudo echo printf cd";

const words = (s: string) => new Set(s.split(" "));
const KW = { c: words(C_KW), py: words(PY_KW), sh: words(SH_KW) };

type Family = "c" | "py" | "sh" | "json" | "yaml" | "diff" | "none";

export function familyOf(lang: string, code: string): Family {
  const l = lang.toLowerCase();
  if (/^(diff|patch)$/.test(l)) return "diff";
  if (/^(py|python|python3)$/.test(l)) return "py";
  if (/^(sh|bash|zsh|shell|console|fish|terminal)$/.test(l)) return "sh";
  if (/^(json|jsonc|json5)$/.test(l)) return "json";
  if (/^(ya?ml|toml|ini|conf)$/.test(l)) return "yaml";
  if (
    /^(js|jsx|ts|tsx|javascript|typescript|rust|rs|go|java|kotlin|kt|swift|c|cpp|c\+\+|h|hpp|cs|csharp|scala|dart|php|css|scss|zig)$/.test(
      l,
    )
  )
    return "c";
  if (l) return "none";
  // No language given: code-looking text gets the C-like rules.
  return /[{};]|=>|\bfunction\b|\bconst\b|\bimport\b/.test(code) ? "c" : "none";
}

/** One line at a time (multi-line comments and strings carry over). */
export function highlight(code: string, lang = ""): Span[][] {
  const fam = familyOf(lang, code);
  const lines = code.split("\n");
  if (fam === "none") return lines.map((s) => [{ t: "plain", s }]);
  if (fam === "diff")
    return lines.map((s) => [
      {
        t: /^\+(?!\+\+)/.test(s)
          ? "add"
          : /^-(?!--)/.test(s)
            ? "del"
            : /^@@/.test(s)
              ? "kw"
              : "plain",
        s,
      },
    ]);
  const out: Span[][] = [];
  let open: "block" | null = null; // inside /* … */
  for (const line of lines) {
    const spans: Span[] = [];
    const push = (t: Tok, s: string) => {
      if (!s) return;
      const last = spans.at(-1);
      if (last && last.t === t) last.s += s;
      else spans.push({ t, s });
    };
    let i = 0;
    if (open === "block") {
      const end = line.indexOf("*/");
      if (end < 0) {
        push("com", line);
        out.push(spans);
        continue;
      }
      push("com", line.slice(0, end + 2));
      i = end + 2;
      open = null;
    }
    while (i < line.length) {
      const rest = line.slice(i);
      const ch = line[i] as string;
      // comments
      if (
        (fam === "c" && rest.startsWith("//")) ||
        ((fam === "py" || fam === "sh" || fam === "yaml") && ch === "#")
      ) {
        push("com", rest);
        break;
      }
      if (fam === "c" && rest.startsWith("/*")) {
        const end = rest.indexOf("*/", 2);
        if (end < 0) {
          push("com", rest);
          open = "block";
          break;
        }
        push("com", rest.slice(0, end + 2));
        i += end + 2;
        continue;
      }
      // strings (one line)
      if (ch === '"' || ch === "'" || (ch === "`" && fam === "c")) {
        let j = i + 1;
        while (j < line.length && line[j] !== ch) j += line[j] === "\\" ? 2 : 1;
        const s = line.slice(i, Math.min(j + 1, line.length));
        // A JSON / YAML key: a string (or word) followed by ":".
        const isKey = (fam === "json" || fam === "yaml") && /^\s*:/.test(line.slice(i + s.length));
        push(isKey ? "key" : "str", s);
        i += s.length;
        continue;
      }
      // numbers
      const num = /^(0x[\da-f]+|\d[\d_]*(\.\d+)?(e[+-]?\d+)?)\b/i.exec(rest);
      if (num && !/[\w$]/.test(line[i - 1] ?? "")) {
        push("num", num[0]);
        i += num[0].length;
        continue;
      }
      // words
      const w = /^[A-Za-z_$][\w$]*/.exec(rest);
      if (w) {
        const word = w[0];
        const after = line.slice(i + word.length);
        if (
          fam === "yaml" &&
          /^\s*[:=]/.test(after) &&
          !spans.some((x) => x.t !== "plain" || x.s.trim())
        )
          push("key", word);
        else if (fam === "sh" && /^\$/.test(word)) push("type", word);
        else if (
          fam !== "json" &&
          fam !== "yaml" &&
          KW[fam === "py" ? "py" : fam === "sh" ? "sh" : "c"].has(word)
        )
          push("kw", word);
        else if ((fam === "json" || fam === "yaml") && /^(true|false|null|yes|no)$/.test(word))
          push("kw", word);
        else if (/^\s*\(/.test(after) && fam !== "json") push("fn", word);
        else if (/^[A-Z][A-Za-z0-9]*[a-z][A-Za-z0-9]*$/.test(word) && fam !== "sh")
          push("type", word);
        else push("plain", word);
        i += word.length;
        continue;
      }
      // shell variables
      if (fam === "sh" && ch === "$") {
        const v = /^\$(\{[^}]*\}|\w+|.)/.exec(rest);
        if (v) {
          push("type", v[0]);
          i += v[0].length;
          continue;
        }
      }
      push(/[{}()[\];,.<>=+\-*/%!&|^~?:@]/.test(ch) ? "punct" : "plain", ch);
      i++;
    }
    out.push(spans);
  }
  return out;
}
