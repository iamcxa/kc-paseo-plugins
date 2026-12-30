import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";
import { SHAPE } from "./names";

const text = z.string().min(1);
const job = z.object({ id: z.string() });
const variableName = z.string().regex(SHAPE);

const variable = z.object({ name: variableName, ref: z.string().startsWith("op://") });

const project = z.object({
  root: text,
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

const tokenResult = z.object({
  state: z.enum(["missing", "truncated", "invalid", "ok", "unsupported"]),
  vaults: z.array(z.string()),
});

export const tokenStatus = defineRpc({
  name: "token.status",
  input: z.object({ serviceAccount: text }),
  output: tokenResult,
});
export type TokenStatus = z.output<typeof tokenStatus.output>;

export const storeToken = defineRpc({
  name: "token.store",
  input: z.object({ serviceAccount: text, token: text }),
  output: tokenResult,
});

export const listItems = defineRpc({
  name: "vault.items",
  input: z.object({ serviceAccount: text, vault: text }),
  output: z.object({ items: z.array(z.object({ id: z.string(), title: z.string() })) }),
});

export const listFields = defineRpc({
  name: "vault.fields",
  input: z.object({
    serviceAccount: text,
    vault: text,
    item: z.object({ id: z.string().regex(/^[A-Za-z0-9]+$/), title: z.string() }),
  }),
  output: z.object({ fields: z.array(z.object({ label: z.string(), ref: z.string() })) }),
});

export const checkField = defineRpc({
  name: "field.check",
  input: z.object({ serviceAccount: text, ref: variable.shape.ref }),
  output: z.object({ ok: z.boolean() }),
});

const sessionScope = z.object({ agentId: text, workspaceId: text });
export type SessionScope = z.output<typeof sessionScope>;

/** The line the plugin adds to a conversation after a reload. */
export const credentialsMarker = {
  kind: "credentials",
  version: 1,
  data: z.object({ names: z.array(variableName), failed: z.array(variableName) }),
};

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
    /** What Paseo's screen shows before an added credential loads. Null where the host cannot apply. */
    confirm: z.object({
      title: z.string(),
      serviceAccount: z.string(),
      variables: z.array(variable),
      /** The host asks for Touch ID after Allow. */
      touchId: z.boolean(),
    }).nullable(),
  }),
});
export type SessionCredentials = z.output<typeof sessionEnv.output>;

export const applySessionEnv = defineRpc({
  name: "session.env.apply",
  input: sessionScope.extend({ names: z.array(variableName), revision: text, confirmed: z.boolean().optional() }),
  output: job,
});

const applyResult = z.enum(["applied", "pending", "cancelled", "changed", "busy", "confirming", "unavailable", "unknown"]);
export type ApplyResult = z.output<typeof applyResult>;

export const applyStatus = defineRpc({
  name: "session.env.status",
  input: job,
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
    serviceAccount: text,
    vault: text,
    title: itemTitle,
    entries: z.array(z.object({ name: variableName, value: text })).min(1),
  }),
  output: job,
});

const importResult = z.union([z.object({ variables: z.array(variable) }), z.object({ error: z.string() })]);
export type ImportResult = z.output<typeof importResult>;

export const importStatus = defineRpc({
  name: "env.import.status",
  input: job,
  output: z.object({ result: importResult.nullable() }),
});
