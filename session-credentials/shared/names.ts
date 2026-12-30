import type { Variable } from "./config";

export const SHAPE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const UPPER = /^[A-Z_][A-Z0-9_]*$/;
// 1Password gives these labels to its built-in fields, so they do not identify a secret.
const BUILT_IN = new Set(["credential", "password", "username"]);
// Replacing these stops the agent or this plugin from working.
const RESERVED = new Set(["PATH", "HOME", "NODE_OPTIONS", "OP_SERVICE_ACCOUNT_TOKEN"]);

export function defaultName(item: string, field: string): string {
  if (SHAPE.test(field) && !BUILT_IN.has(field.toLowerCase())) return field;
  if (UPPER.test(item)) return item;
  const name = `${item}_${field}`.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").toUpperCase();
  return /^\d/.test(name) ? `_${name}` : name;
}

export function nameError(name: string, taken: readonly string[]): string | null {
  if (!SHAPE.test(name)) return "Use letters, digits and underscores, and do not start with a digit";
  if (RESERVED.has(name)) return `${name} is reserved`;
  if (taken.includes(name)) return `${name} is already used`;
  return null;
}

export function sourceOf(ref: string): { item: string; field: string } {
  const [, item = "", ...path] = ref.replace(/^op:\/\//, "").split("/");
  return { item, field: path.at(-1) ?? "" };
}

/** Finds a shown variable in a newer list, where a queued edit may have renamed or removed it. */
export function finder(shown: readonly Variable[], { name, ref }: Variable) {
  return (list: readonly Variable[]): number => {
    const exact = list.findIndex((v) => v.name === name && v.ref === ref);
    if (exact >= 0) return exact;
    const renamed = list.filter((v) => v.ref === ref && !shown.some((s) => s.name === v.name));
    return renamed.length === 1 ? list.indexOf(renamed[0]) : -1;
  };
}

export const basename = (path: string) => path.split("/").filter(Boolean).pop() ?? path;
export const shortPath = (path: string) => path.replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, "~");

/** Shows control and bidirectional characters as codes, so a name cannot rearrange the text around it. */
export function visible(value: string) {
  return value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,
    (character) => `\\u{${(character.codePointAt(0) ?? 0).toString(16)}}`);
}
