import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const variableName = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/);

const variable = z.object({
  name: variableName,
  ref: z.string().startsWith("op://"),
});

const project = z.object({
  root: z.string().min(1),
  serviceAccount: z.string().default(""),
  vault: z.string().default(""),
  variables: z.array(variable).default([]),
  prompt: z.string().default(""),
});
export type Project = z.infer<typeof project>;
export type Variable = z.infer<typeof variable>;

export const settingsDocument = defineSettings({
  id: "projects",
  scope: "host",
  version: 1,
  schema: z.object({
    projects: z.array(project).default([]),
    /** Keychain names of saved connections, including ones no project uses yet. */
    connections: z.array(z.string()).default([]),
  }),
});

const tokenState = z.enum(["missing", "truncated", "invalid", "ok", "unsupported"]);
const tokenResult = z.object({ state: tokenState, vaults: z.array(z.string()) });

export const tokenStatus = defineRpc({
  name: "token.status",
  input: z.object({ serviceAccount: z.string().min(1) }),
  output: tokenResult,
});
export type TokenStatus = z.output<typeof tokenStatus.output>;

export const storeToken = defineRpc({
  name: "token.store",
  input: z.object({ serviceAccount: z.string().min(1), token: z.string().min(1) }),
  output: tokenResult,
});

export const listItems = defineRpc({
  name: "vault.items",
  input: z.object({ serviceAccount: z.string().min(1), vault: z.string().min(1) }),
  output: z.object({ items: z.array(z.object({ id: z.string(), title: z.string() })) }),
});

export const listFields = defineRpc({
  name: "vault.fields",
  input: z.object({
    serviceAccount: z.string().min(1),
    vault: z.string().min(1),
    item: z.object({ id: z.string().regex(/^[A-Za-z0-9]+$/), title: z.string() }),
  }),
  output: z.object({ fields: z.array(z.object({ label: z.string(), ref: z.string() })) }),
});

export const checkField = defineRpc({
  name: "field.check",
  input: z.object({ serviceAccount: z.string().min(1), ref: variable.shape.ref }),
  output: z.object({ ok: z.boolean() }),
});

const sessionScope = z.object({ agentId: z.string().min(1), workspaceId: z.string().min(1) });
export type SessionScope = z.output<typeof sessionScope>;

export const sessionEnv = defineRpc({
  name: "session.env",
  input: sessionScope,
  output: z.object({
    root: z.string().nullable(),
    names: z.array(variableName).nullable(),
    /** Approved, but 1Password did not return a value at the last open. */
    failed: z.array(variableName),
    available: z.array(variableName),
    approved: z.array(variableName),
    revision: z.string().nullable(),
    busy: z.boolean(),
  }),
});
export type SessionCredentials = z.output<typeof sessionEnv.output>;

export const applySessionEnv = defineRpc({
  name: "session.env.apply",
  input: sessionScope.extend({ names: z.array(variableName), revision: z.string().min(1) }),
  output: z.object({ id: z.string() }),
});

const applyResult = z.enum(["applied", "pending", "cancelled", "changed", "busy", "confirming", "unavailable", "unknown"]);
export type ApplyResult = z.output<typeof applyResult>;

export const applyStatus = defineRpc({
  name: "session.env.status",
  input: z.object({ id: z.string() }),
  output: z.object({ result: applyResult.nullable() }),
});

export const projectRoots = defineRpc({
  name: "project.roots",
  input: z.object({ paths: z.array(z.string()) }),
  output: z.object({ roots: z.array(z.string()) }),
});

export const listAccounts = defineRpc({
  name: "account.list",
  input: z.object({}),
  output: z.object({ accounts: z.array(z.object({ id: z.string(), label: z.string() })) }),
});

/** Slashes and quotes would break the op:// reference to the new item. */
export const itemTitle = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9 ._-]*$/);

export const startImport = defineRpc({
  name: "env.import.start",
  input: z.object({
    accountId: z.string().regex(/^[A-Za-z0-9]+$/),
    serviceAccount: z.string().min(1),
    vault: z.string().min(1),
    title: itemTitle,
    entries: z.array(z.object({ name: variableName, value: z.string().min(1) })).min(1),
  }),
  output: z.object({ id: z.string() }),
});

export const importStatus = defineRpc({
  name: "env.import.status",
  input: z.object({ id: z.string() }),
  output: z.discriminatedUnion("state", [
    z.object({ state: z.literal("waiting") }),
    z.object({ state: z.literal("saved"), variables: z.array(variable) }),
    z.object({ state: z.literal("failed"), message: z.string() }),
  ]),
});
