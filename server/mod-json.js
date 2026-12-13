import JSON5 from "json5";
// Some released mods contain Gson-compatible metadata with comments, trailing commas
// or literal control characters in quoted text. Read these without altering the JAR.
export function parseModJson(text) {
  try {
    return JSON.parse(text);
  } catch {}
  let result = "",
    quote = null,
    escaped = false,
    lineComment = false,
    blockComment = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i],
      next = text[i + 1];
    if (lineComment) {
      result += c;
      if (c === "\n") lineComment = false;
      continue;
    }
    if (blockComment) {
      result += c;
      if (c === "*" && next === "/") {
        result += next;
        i++;
        blockComment = false;
      }
      continue;
    }
    if (quote) {
      if (escaped) {
        result += c;
        escaped = false;
        continue;
      }
      if (c === "\\") {
        result += c;
        escaped = true;
        continue;
      }
      if (c === quote) {
        result += c;
        quote = null;
        continue;
      }
      result += c.charCodeAt(0) < 32 ? JSON.stringify(c).slice(1, -1) : c;
      continue;
    }
    if (c === "/" && next === "/") {
      result += "//";
      i++;
      lineComment = true;
      continue;
    }
    if (c === "/" && next === "*") {
      result += "/*";
      i++;
      blockComment = true;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    result += c;
  }
  return JSON5.parse(result);
}
