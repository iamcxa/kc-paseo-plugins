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

export const projectEnv = defineSettings({
  id: "projects",
  scope: "host",
  version: 1,
  schema: z.object({ projects: z.array(project).default([]) }),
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

export const listRefs = defineRpc({
  name: "vault.list-refs",
  input: z.object({ serviceAccount: z.string().min(1), vault: z.string().min(1) }),
  output: z.object({ refs: z.array(z.string()) }),
});

export const testProject = defineRpc({
  name: "project.test",
  input: z.object({ project }),
  output: z.object({
    results: z.array(z.object({ name: z.string(), ok: z.boolean(), error: z.string().optional() })),
  }),
});

const sessionScope = z.object({ agentId: z.string().min(1), workspaceId: z.string().min(1) });
export type SessionScope = z.output<typeof sessionScope>;

export const sessionEnv = defineRpc({
  name: "session.env",
  input: sessionScope,
  output: z.object({
    names: z.array(variableName).nullable(),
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
  output: z.enum(["applied", "pending", "cancelled", "changed", "busy", "unavailable"]),
});
export type ApplyResult = z.output<typeof applySessionEnv.output>;

export const importConductor = defineRpc({
  name: "project.import-conductor",
  input: z.object({ root: z.string().min(1) }),
  output: z.object({ names: z.array(z.string()), prompt: z.string() }),
});
