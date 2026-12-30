import { createHash, randomUUID } from "node:crypto";
import type { z } from "zod";
import type { PluginHandlerContext, PluginServerContext } from "@getpaseo/plugin/server";
import { applySessionEnv, applyStatus, credentialsMarker, sessionEnv, type ApplyResult, type Project, type SessionScope, type Variable } from "../shared/config";
import { createJobs } from "./jobs";
import { confirmLocalApproval } from "./local-approval";
import { readFields } from "./onepassword";
import { mainCheckout } from "./project-root";

// Paseo fails the whole open after 30 seconds. Past this budget the agent opens without the missing values.
const READ_BUDGET_MS = 15_000;

type Opened = { names: string[]; failed: string[] };
type Grant = { workspaceId: string; root: string; serviceAccount: string; variables: Variable[] };

function selectable(project: Project | null): Variable[] {
  const variables = project?.serviceAccount ? project.variables : [];
  return variables.filter(({ name }) =>
    name !== "OP_SERVICE_ACCOUNT_TOKEN" && variables.filter((v) => v.name === name).length === 1);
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

/** A model cannot see its environment, and guesses a variable name when it needs a missing token. */
function credentialsNote(loaded: string[], failed: string[], other: string[]) {
  return [
    loaded.length && `The user loaded these credentials from 1Password into this session's environment variables: ${loaded.join(", ")}. Commands you run can use them by name. Never print their values.`,
    failed.length && `These approved credentials could not be read from 1Password and are not set: ${failed.join(", ")}.`,
    other.length && `This project also has credentials that are not loaded in this session: ${other.join(", ")}. If a task needs one, ask the user to select Credentials above the message box, check it, and choose Apply and reload.`,
    "Only the user approves a load. Never select, allow or apply credentials yourself, through Paseo's screen or by calling the plugin.",
  ].filter(Boolean).join("\n");
}

/** A line in the conversation that shows what this reload left loaded. */
async function mark(paseo: PluginHandlerContext["paseo"], agentId: string, { names, failed }: Opened) {
  try {
    await paseo.agents.ref(agentId).timeline.append({
      type: "plugin",
      id: randomUUID(),
      kind: credentialsMarker.kind,
      version: credentialsMarker.version,
      data: { names, failed },
    });
  } catch {
    // The reload stands whether or not the line is written.
  }
}

export function registerSessionCredentials(
  server: PluginServerContext,
  projectFor: (cwd: string) => Promise<Project | null>,
) {
  const grants = new Map<string, Grant>();
  const loaded = new Map<string, Opened>();
  const applying = new Set<string>();
  const reopens = new Map<string, { opened?: Opened }>();
  let confirming = false;

  async function session(scope: SessionScope, paseo: PluginHandlerContext["paseo"], found?: () => void) {
    const agent = (await paseo.agents.ref(scope.agentId).refresh())?.agent;
    if (!agent || agent.archivedAt || agent.workspaceId !== scope.workspaceId) return null;
    found?.();
    const project = await projectFor(agent.cwd);
    const available = selectable(project);
    const approved = approvedVariables(grants.get(agent.id), scope.workspaceId, project, available);
    const revision = createHash("sha256").update(JSON.stringify([
      scope.workspaceId, agent.cwd, project?.root, project?.serviceAccount, available, approved,
    ])).digest("hex");
    const busy = agent.status === "running" || agent.status === "initializing" ||
      Boolean(agent.activeTurn || agent.pendingPermissions?.length);
    const title = (agent.title || "Untitled").replace(/\s+/g, " ").slice(0, 120);
    return { agent, title, project, available, approved, revision, busy };
  }

  server.addHook("agent.open.before", async ({ request }, { signal }) => {
    if (request.purpose !== "interactive") return;

    const grant = grants.get(request.agentId);
    const project = await projectFor(request.cwd);
    if (signal.aborted) return;
    const available = selectable(project);
    const variables = approvedVariables(grant, request.workspaceId ?? "", project, available);
    const budget = new AbortController();
    const stop = () => budget.abort();
    signal.addEventListener("abort", stop);
    const timer = setTimeout(stop, READ_BUDGET_MS);
    const values = await readFields(project?.serviceAccount ?? "", variables, budget.signal);
    clearTimeout(timer);
    if (signal.aborted || grants.get(request.agentId) !== grant) return;

    const names = Object.keys(values).sort();
    const failed = variables.map(({ name }) => name).filter((name) => !names.includes(name)).sort();
    const reopen = reopens.get(request.agentId);
    if (reopen) reopen.opened = { names, failed };
    // A refresh may only prepare changes for a future reopen. The explicit reload acknowledges it below.
    if (request.reason === "refresh") loaded.delete(request.agentId);
    else loaded.set(request.agentId, { names, failed });
    if (!available.length) return;
    const env = { ...request.env, ...values };
    if (!request.capabilities.appendSystemPrompt) return { ...request, env };
    const other = available.map(({ name }) => name).filter((name) => !names.includes(name) && !failed.includes(name)).sort();
    return { ...request, env, appendSystemPrompt: [...(request.appendSystemPrompt ?? []), credentialsNote(names, failed, other)] };
  });

  server.addHook("agent.close.after", async ({ agent }) => {
    loaded.delete(agent.id);
  });

  server.addHook("agent.archive.after", async ({ agent }) => {
    grants.delete(agent.id);
    loaded.delete(agent.id);
    reopens.delete(agent.id);
  });

  server.handle(sessionEnv, async (scope, { paseo }) => {
    const current = await session(scope, paseo);
    const opened = current ? loaded.get(scope.agentId) : undefined;
    return {
      root: current ? current.project?.root ?? await mainCheckout(current.agent.cwd) : null,
      names: opened?.names ?? null,
      failed: opened?.failed ?? [],
      available: current?.available.map(({ name }) => name).sort() ?? [],
      approved: current?.approved.map(({ name }) => name).sort() ?? [],
      revision: current?.revision ?? null,
      busy: Boolean(current?.busy || applying.has(scope.agentId)),
      confirm: (process.platform === "darwin" || process.platform === "linux") && current?.project
        ? {
          title: current.title,
          serviceAccount: current.project.serviceAccount,
          variables: current.available,
          touchId: process.platform === "darwin",
        }
        : null,
    };
  });

  async function apply(
    input: z.output<typeof applySessionEnv.input>,
    paseo: PluginHandlerContext["paseo"],
    release: () => PluginHandlerContext["paseo"],
  ): Promise<ApplyResult> {
    const { agentId, workspaceId } = input;
    if (applying.has(agentId)) return "busy";
    applying.add(agentId);
    try {
      // The caller's client reads the conversation, which checks what the caller may see. The rest can take
      // longer than a request, so the request ends here.
      const current = await session(input, paseo, () => { paseo = release(); });
      if (!current) return "unavailable";
      if (current.busy) return "busy";
      if (current.revision !== input.revision) return "changed";

      const names = new Set(input.names);
      const selected = current.available.filter(({ name }) => names.has(name));
      if (selected.length !== names.size) return "changed";

      const additions = selected.filter((v) => !current.approved.includes(v));
      if (additions.length && current.project) {
        if (process.platform !== "darwin" && process.platform !== "linux") return "unavailable";
        // The answer given on Paseo's screen. Any program can claim it, so a Mac also asks for Touch ID.
        if (!input.confirmed) return "cancelled";
        if (process.platform === "darwin") {
          if (confirming) return "confirming";
          confirming = true;
          const allowed = await confirmLocalApproval({ title: current.title, agentId, root: current.project.root }, current.project.serviceAccount, additions)
            .finally(() => { confirming = false; });
          if (!allowed) return "cancelled";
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

      const reopen: { opened?: Opened } = {};
      reopens.set(agentId, reopen);
      try {
        const result = await paseo.agents.ref(agentId).reload();
        if (!result || reopens.get(agentId) !== reopen || !reopen.opened) return "pending";
        loaded.set(agentId, reopen.opened);
        await mark(paseo, agentId, reopen.opened);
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
  }

  const applies = createJobs<ApplyResult>("unknown");
  // A request ends after 30 seconds, and the lookup, approval and reload can each take longer. Paseo 0.23
  // also closes a handler's client when it returns, so the handler stays until the conversation is read, and
  // the plugin's own client carries on. 0.21 and 0.22 have no such client, and keep the handler's open.
  server.handle(applySessionEnv, async (input, { paseo }) => {
    let leave = () => {};
    const released = new Promise<void>((resolve) => { leave = resolve; });
    const own = (server as { paseo?: PluginHandlerContext["paseo"] }).paseo ?? paseo;
    const work = apply(input, paseo, () => { leave(); return own; }).catch((): ApplyResult => "unknown");
    await Promise.race([work, released]);
    return applies.start(work);
  });
  server.handle(applyStatus, applies.read);
}
