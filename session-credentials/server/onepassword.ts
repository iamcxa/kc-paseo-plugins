import { execCommand } from "@getpaseo/plugin/server";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import type { TokenStatus, Variable } from "../shared/config";
import { readTokenFile, writeTokenFile } from "./token-file";

const KEYCHAIN = "/usr/bin/security";
const ACCOUNT = "op-service-account-token";
const OP = ["/opt/homebrew/bin/op", "/usr/local/bin/op", "/usr/bin/op"].find(existsSync) ?? "op";
const limits = { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 };

const supported = () => process.platform === "darwin" || process.platform === "linux";

async function readToken(account: string, signal?: AbortSignal) {
  if (!account || !supported()) return null;
  if (process.platform === "linux") return readTokenFile(account, signal);
  try {
    const { stdout } = await execCommand(KEYCHAIN, [
      "find-generic-password", "-a", ACCOUNT, "-s", account, "-w",
    ], { ...limits, signal });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

/** The host's own op settings could choose another account, vault, format or Connect server. */
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("OP_")));

async function op(token: string, args: string[], signal?: AbortSignal) {
  const { stdout } = await execCommand(OP, args, {
    ...limits, signal, env: { ...cleanEnv(), OP_SERVICE_ACCOUNT_TOKEN: token },
  });
  return stdout;
}

export async function tokenStatus(account: string): Promise<TokenStatus> {
  if (!supported()) return { state: "unsupported", vaults: [] };
  const token = await readToken(account);
  if (!token) return { state: "missing", vaults: [] };
  if (token.length === 128) return { state: "truncated", vaults: [] };
  return checkToken(token);
}

async function checkToken(token: string): Promise<TokenStatus> {
  try {
    const vaults: { name: string }[] = JSON.parse(await op(token, ["vault", "list", "--format", "json"]));
    return { state: "ok", vaults: vaults.map(({ name }) => name) };
  } catch {
    return { state: "invalid", vaults: [] };
  }
}

export async function storeToken(account: string, raw: string) {
  if (!supported()) throw new Error("Saving tokens requires a macOS or Linux Paseo host.");
  const token = raw.trim();
  if (!token.startsWith("ops_")) throw new Error("Enter a 1Password service account token starting with ops_.");
  if (token.length === 128) throw new Error("This token looks truncated. Copy it again from 1Password.");
  if ([account, token].some((value) => ["\r", "\n", "\0"].some((character) => value.includes(character)))) {
    throw new Error("The account name and token must each fit on one line.");
  }

  if (process.platform === "linux") {
    // A token that does not work must not replace one that does.
    const status = await checkToken(token);
    if (status.state === "ok") await writeTokenFile(account, token);
    return status;
  }
  return storeInKeychain(account, token);
}

async function storeInKeychain(account: string, token: string) {
  // Quote for security's line parser. Stdin keeps the token out of the process arguments.
  const quote = (value: string) => `"${value.replace(/["\\]/g, "\\$&")}"`;
  const command = `add-generic-password -U -a ${ACCOUNT} -s ${quote(account)} -w ${quote(token)}\n`;
  if (Buffer.byteLength(command) >= 4096) throw new Error("The account name and token are too long to save.");
  // A token that does not work must not replace one that does.
  const status = await checkToken(token);
  if (status.state !== "ok") return status;
  try {
    await new Promise<void>((resolve, reject) => {
      const child = execFile(KEYCHAIN, ["-i"], limits, (error) => error ? reject(error) : resolve());
      child.stdin?.on("error", reject).end(command);
    });
  } catch {
    throw new Error("Could not save the token to the macOS Keychain.");
  }
  return status;
}

type ItemField = {
  label?: string;
  purpose?: string;
  reference?: string;
  section?: { id: string };
};

async function browse<T>(account: string, args: string[]): Promise<T> {
  const token = await readToken(account);
  if (!token) throw new Error("Save a service account token before browsing a vault.");
  try {
    return JSON.parse(await op(token, [...args, "--format", "json"]));
  } catch {
    throw new Error("Could not browse this vault. Check the 1Password connection and vault access.");
  }
}

/** Vault names can repeat across accounts, so a write targets the ID the service account sees. */
export async function vaultId(account: string, vault: string) {
  const [match, ...others] = (await browse<{ id: string; name: string }[]>(account, ["vault", "list"]))
    .filter(({ name }) => name === vault);
  if (!match || others.length) throw new Error("Could not identify the project's vault. Choose the vault again.");
  return match.id;
}

export async function listItems(account: string, vault: string) {
  const items = await browse<{ id: string; title: string }[]>(account, ["item", "list", "--vault", vault]);
  return items.map(({ id, title }) => ({ id, title })).sort((a, b) => a.title.localeCompare(b.title));
}

export async function listFields(account: string, vault: string, item: { id: string; title: string }) {
  const { fields = [] } = await browse<{ fields?: ItemField[] }>(account, ["item", "get", item.id, "--vault", vault]);
  return fields.flatMap(({ label, purpose, reference, section }) => {
    if (!label || purpose === "NOTES") return [];
    const path = section ? `${section.id}/${label}` : label;
    return [{ label, ref: reference?.startsWith("op://") ? reference : `op://${vault}/${item.title}/${path}` }];
  });
}

export async function readFields(account: string, variables: Variable[], signal?: AbortSignal) {
  const env: Record<string, string> = Object.create(null);
  const token = variables.length ? await readToken(account, signal) : null;
  if (!token) return env;
  await Promise.all(variables.map(async ({ name, ref }) => {
    try {
      env[name] = await op(token, ["read", "--no-newline", ref], signal);
    } catch {
      // The caller reports the names that are missing.
    }
  }));
  return env;
}

/** Runs op as the signed-in person. 1Password asks them to approve on this Mac. */
function personalOp(args: string[], input = ""): Promise<string> {
  return new Promise((resolve, reject) => {
    // op ignores Node's socket stdin and only reads a real pipe. exec keeps op as the process the timeout stops.
    const child = execFile("/bin/bash", ["-c", 'exec "$0" "$@" < <(/bin/cat)', OP, ...args], { ...limits, timeout: 120_000, env: cleanEnv() }, (error, stdout, stderr) => {
      if (!error) resolve(stdout);
      else if (/dismissed|denied|cancel/i.test(stderr)) reject(new Error("The 1Password request was dismissed. Nothing was saved."));
      else if (/vault/i.test(stderr)) reject(new Error("This 1Password account cannot save to the project's vault."));
      else reject(new Error("1Password could not save the item. Check that the 1Password app is unlocked and its CLI integration is on."));
    });
    child.stdin?.on("error", () => {}).end(input);
  });
}

export async function listAccounts() {
  const accounts: { account_uuid: string; url: string; email: string }[] =
    JSON.parse(await personalOp(["account", "list", "--format", "json"])) ?? [];
  return accounts.map(({ account_uuid, url, email }) => ({ id: account_uuid, label: `${url} · ${email}` }));
}

/** Creates one item. The values go through stdin, so they never appear in the process list. */
export async function createItem(accountId: string, vault: { id: string; name: string }, title: string, entries: { name: string; value: string }[]) {
  const saved = await personalOp(["item", "create", "--account", accountId, "--vault", vault.id, "--format", "json", "-"], JSON.stringify({
    title,
    category: "SECURE_NOTE",
    fields: entries.map(({ name, value }) => ({ id: name, label: name, type: "CONCEALED", value })),
  }));
  let fields: ItemField[] = [];
  try {
    fields = JSON.parse(saved).fields ?? [];
  } catch {
    // The item is saved. The error would quote op's output, which contains the values.
  }
  // 1Password's own references also work for vault names that a reference cannot contain.
  return entries.map(({ name }) => ({
    name, ref: fields.find(({ label }) => label === name)?.reference ?? `op://${vault.name}/${title}/${name}`,
  }));
}
