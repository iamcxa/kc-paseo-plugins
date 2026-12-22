export type EnvEntry = { name: string; value: string };

const ENTRY = /^[ \t]*(?:export[ \t]+)?([A-Za-z_][A-Za-z0-9_]*)[ \t]*=[ \t]*(?:"((?:\\[\s\S]|[^"\\])*)"|'([^']*)'|`([^`]*)`|([^\r\n]*))/gm;
const ESCAPES: Record<string, string> = { n: "\n", r: "\r", t: "\t", "\\": "\\", '"': '"', $: "$", "`": "`" };

/** Reads .env text. A later entry replaces an earlier one with the same name. */
export function parseEnv(text: string): EnvEntry[] {
  const entries = new Map<string, string>();
  for (const [, name, double, single, backtick, bare] of text.matchAll(ENTRY)) {
    const value = double !== undefined ? double.replace(/\\([\s\S])/g, (_, c: string) => ESCAPES[c] ?? `\\${c}`)
      : single ?? backtick ?? (bare ?? "").replace(/(^|\s)#.*$/, "").trim();
    entries.set(name, value);
  }
  return [...entries].map(([name, value]) => ({ name, value }));
}
