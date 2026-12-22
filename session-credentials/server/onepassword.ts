import { execCommand } from "@getpaseo/plugin/server";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import type { Project, TokenStatus } from "../shared/config";

const KEYCHAIN = "/usr/bin/security";
const ACCOUNT = "op-service-account-token";
const OP = ["/opt/homebrew/bin/op", "/usr/local/bin/op"].find(existsSync) ?? "op";
const limits = { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 };

async function readToken(account: string, signal?: AbortSignal) {
  if (!account || process.platform !== "darwin") return null;
  try {
    const { stdout } = await execCommand(KEYCHAIN, [
      "find-generic-password", "-a", ACCOUNT, "-s", account, "-w",
    ], { ...limits, signal });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

async function op(token: string, args: string[], signal?: AbortSignal) {
  const env: NodeJS.ProcessEnv = { ...process.env, OP_SERVICE_ACCOUNT_TOKEN: token };
  // Connect configuration takes precedence over a service account in the CLI.
  delete env.OP_CONNECT_HOST;
  delete env.OP_CONNECT_TOKEN;
  const { stdout } = await execCommand(OP, args, {
    ...limits, signal, env,
  });
  return stdout;
}

export async function tokenStatus(account: string): Promise<TokenStatus> {
  if (process.platform !== "darwin") return { state: "unsupported", vaults: [] };
  const token = await readToken(account);
  if (!token) return { state: "missing", vaults: [] };
  if (token.length === 128) return { state: "truncated", vaults: [] };
  try {
    const vaults: { name: string }[] = JSON.parse(await op(token, ["vault", "list", "--format", "json"]));
    return { state: "ok", vaults: vaults.map(({ name }) => name) };
  } catch {
    return { state: "invalid", vaults: [] };
  }
}

export async function storeToken(account: string, raw: string) {
  if (process.platform !== "darwin") throw new Error("Saving tokens requires a macOS Paseo host.");
  const token = raw.trim();
  if (!token.startsWith("ops_")) throw new Error("Enter a 1Password service account token starting with ops_.");
  if (token.length === 128) throw new Error("This token looks truncated. Copy it again from 1Password.");
  if ([account, token].some((value) => ["\r", "\n", "\0"].some((character) => value.includes(character)))) {
    throw new Error("The account name and token must each fit on one line.");
  }

  // Quote for security's line parser. Stdin keeps the token out of the process arguments.
  const quote = (value: string) => `"${value.replace(/["\\]/g, "\\$&")}"`;
  const command = `add-generic-password -U -a ${ACCOUNT} -s ${quote(account)} -w ${quote(token)}\n`;
  if (Buffer.byteLength(command) >= 4096) throw new Error("The account name and token are too long to save.");
  try {
    await new Promise<void>((resolve, reject) => {
      const child = execFile(KEYCHAIN, ["-i"], limits, (error) => error ? reject(error) : resolve());
      child.stdin?.on("error", reject).end(command);
    });
  } catch {
    throw new Error("Could not save the token to the macOS Keychain.");
  }
  return tokenStatus(account);
}

type ItemField = {
  label?: string;
  purpose?: string;
  reference?: string;
  section?: { id: string };
};

export async function listRefs(account: string, vault: string): Promise<string[]> {
  const token = await readToken(account);
  if (!token) throw new Error("Save a service account token before browsing a vault.");
  try {
    const items: { id: string; title: string }[] = JSON.parse(
      await op(token, ["item", "list", "--vault", vault, "--format", "json"]),
    );
    const refs = new Set<string>();
    for (const { id, title } of items) {
      const item: { fields?: ItemField[] } = JSON.parse(
        await op(token, ["item", "get", id, "--vault", vault, "--format", "json"]),
      );
      for (const field of item.fields ?? []) {
        if (field.purpose === "NOTES") continue;
        if (field.reference?.startsWith("op://")) {
          refs.add(field.reference);
        } else if (field.label) {
          const section = field.section ? `${field.section.id}/` : "";
          refs.add(`op://${vault}/${title}/${section}${field.label}`);
        }
      }
    }
    return [...refs];
  } catch {
    throw new Error("Could not browse this vault. Check the 1Password connection and vault access.");
  }
}

export async function resolveProject(project: Project, signal?: AbortSignal) {
  const env: Record<string, string> = Object.create(null);
  if (project.variables.length === 0) return { env, results: [] };
  const token = await readToken(project.serviceAccount, signal);
  const results = await Promise.all(project.variables.map(async ({ name, ref }) => {
    if (!token) return { name, ok: false, error: "No service account token." };
    try {
      env[name] = await op(token, ["read", "--no-newline", ref], signal);
      return { name, ok: true };
    } catch {
      return { name, ok: false, error: "Check the field reference and vault access." };
    }
  }));
  return { env, results };
}
