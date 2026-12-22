import { createHash } from "node:crypto";
import { basename } from "node:path";
import type { PluginHandlerContext, PluginServerContext } from "@getpaseo/plugin/server";
import { applySessionEnv, sessionEnv, type Project, type SessionScope, type Variable } from "../shared/config";
import { confirmLocalApproval } from "./local-approval";
import { resolveProject } from "./onepassword";
import { mainCheckout } from "./project-root";

type Grant = { workspaceId: string; root: string; serviceAccount: string; variables: Variable[] };

function selectable(project: Project | null): Variable[] {
  const variables = project?.serviceAccount ? project.variables : [];
  const counts = new Map<string, number>();
  for (const { name } of variables) counts.set(name, (counts.get(name) ?? 0) + 1);
  return variables.filter(({ name }) => counts.get(name) === 1 && name !== "OP_SERVICE_ACCOUNT_TOKEN");
}

function approvedVariables(
  grant: Grant | undefined,
  workspaceId: string,
  project: Project | null,
  available: Variable[],
): Variable[] {
  if (!grant || !project || grant.workspaceId !== workspaceId ||
      grant.root !== project.root || grant.serviceAccount !== project.serviceAccount) return [];
  return available.filter((v) => grant.variables.some((g) => g.name === v.name && g.ref === v.ref));
}

/** The environment is invisible to a model until it runs a command, so it is told the names. */
function loadedNote(names: string[]) {
  return `The user loaded these credentials from 1Password into this session's environment variables: ${names.join(", ")}. ` +
    "Commands you run can use them by name. Never print their values.";
}

export function registerSessionCredentials(
  server: PluginServerContext,
  projectFor: (cwd: string) => Promise<Project | null>,
) {
  const grants = new Map<string, Grant>();
  const loaded = new Map<string, string[]>();
  const applying = new Set<string>();
  const reopens = new Map<string, { names?: string[] }>();
  let confirming = false;

  async function session(scope: SessionScope, paseo: PluginHandlerContext["paseo"]) {
    const handle = paseo.agents.ref(scope.agentId);
    const agent = (await handle.refresh())?.agent;
    if (!agent || agent.archivedAt || agent.workspaceId !== scope.workspaceId) return null;
    const project = await projectFor(agent.cwd);
    const available = selectable(project);
    const approved = approvedVariables(grants.get(agent.id), scope.workspaceId, project, available);
    const revision = createHash("sha256").update(JSON.stringify([
      scope.workspaceId, agent.cwd, project?.root, project?.serviceAccount, available, approved,
    ])).digest("hex");
    const busy = agent.status === "running" || agent.status === "initializing" ||
      Boolean(agent.activeTurn || agent.pendingPermissions?.length);
    return { handle, agent, project, available, approved, revision, busy };
  }

  const stopOpen = server.addHook("agent.open.before", async ({ request }, { signal }) => {
    if (request.purpose !== "interactive") return;

    const grant = grants.get(request.agentId);
    const project = grant ? await projectFor(request.cwd) : null;
    const variables = approvedVariables(grant, request.workspaceId ?? "", project, selectable(project));
    const resolved = project && variables.length ? await resolveProject({ ...project, variables }, signal) : null;
    if (signal.aborted || grants.get(request.agentId) !== grant) return;

    const names = Object.keys(resolved?.env ?? {}).sort();
    const reopen = reopens.get(request.agentId);
    if (reopen) reopen.names = names;
    // A refresh may only prepare changes for a future reopen. The explicit reload acknowledges it below.
    if (request.reason !== "refresh") loaded.set(request.agentId, names);
    if (!resolved) return;
    const env = { ...request.env, ...resolved.env };
    if (!names.length || !request.capabilities.appendSystemPrompt) return { ...request, env };
    return { ...request, env, appendSystemPrompt: [...(request.appendSystemPrompt ?? []), loadedNote(names)] };
  });

  const stopClose = server.addHook("agent.close.after", async ({ agent }) => {
    loaded.delete(agent.id);
  });

  const stopArchive = server.addHook("agent.archive.after", async ({ agent }) => {
    grants.delete(agent.id);
    loaded.delete(agent.id);
    reopens.delete(agent.id);
  });

  server.handle(sessionEnv, async (scope, { paseo }) => {
    const current = await session(scope, paseo);
    return {
      root: current ? current.project?.root ?? await mainCheckout(current.agent.cwd) : null,
      names: current ? loaded.get(scope.agentId) ?? null : null,
      available: current?.available.map(({ name }) => name).sort() ?? [],
      approved: current?.approved.map(({ name }) => name).sort() ?? [],
      revision: current?.revision ?? null,
      busy: Boolean(current?.busy || applying.has(scope.agentId)),
    };
  });

  server.handle(applySessionEnv, async (input, { paseo }) => {
    const { agentId, workspaceId } = input;
    if (applying.has(agentId)) return "busy";
    applying.add(agentId);
    try {
      const current = await session(input, paseo);
      if (!current) return "unavailable";
      if (current.busy) return "busy";
      if (current.revision !== input.revision) return "changed";

      const names = new Set(input.names);
      const selected = current.available.filter(({ name }) => names.has(name));
      if (selected.length !== names.size) return "changed";

      const additions = selected.filter(({ name }) => !current.approved.some((v) => v.name === name));
      if (additions.length && current.project) {
        if (confirming) return "busy";
        if (process.platform !== "darwin") return "unavailable";
        confirming = true;
        try {
          const title = (current.agent.title || agentId).replace(/\s+/g, " ").slice(0, 120);
          const label = `${title} · ${basename(current.project.root)}`;
          if (!await confirmLocalApproval(label, current.project.serviceAccount, additions)) return "cancelled";
        } finally {
          confirming = false;
        }
      }

      const ready = await session(input, paseo);
      if (!ready || ready.revision !== current.revision) return "changed";
      if (ready.busy) return "busy";

      if (selected.length && ready.project) {
        grants.set(agentId, {
          workspaceId,
          root: ready.project.root,
          serviceAccount: ready.project.serviceAccount,
          variables: selected,
        });
      } else {
        grants.delete(agentId);
      }

      const reopen: { names?: string[] } = {};
      reopens.set(agentId, reopen);
      try {
        const result = await ready.handle.reload();
        if (!result || reopens.get(agentId) !== reopen || !reopen.names) return "pending";
        loaded.set(agentId, reopen.names);
        return "applied";
      } catch {
        // Keep the approved selection for the next real open.
        return "pending";
      } finally {
        reopens.delete(agentId);
      }
    } finally {
      applying.delete(agentId);
    }
  });

  return () => {
    stopOpen();
    stopClose();
    stopArchive();
  };
}
