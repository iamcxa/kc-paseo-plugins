import type { PluginServerContext } from "@getpaseo/plugin/server";
import { listFields, listItems, resolveProject, storeToken, tokenStatus } from "./server/onepassword";
import { mainCheckout } from "./server/project-root";
import { registerSessionCredentials } from "./server/session-credentials";
import * as rpc from "./shared/config";

export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(rpc.projectEnv);

  async function projectFor(cwd: string): Promise<rpc.Project | null> {
    const current = await settings.read();
    if (current.status !== "ready" || current.values.projects.length === 0) return null;
    const root = await mainCheckout(cwd);
    return current.values.projects.find((p) => p.root === root) ?? null;
  }

  server.addHook("agent.create.before", async ({ request }) => {
    if (request.config.internal) return;
    const project = await projectFor(request.config.cwd);
    if (!project?.prompt.trim()) return;
    const systemPrompt = [request.config.systemPrompt, project.prompt]
      .filter((part) => part?.trim())
      .join("\n\n");
    return { ...request, config: { ...request.config, systemPrompt } };
  });

  server.handle(rpc.tokenStatus, ({ serviceAccount }) => tokenStatus(serviceAccount));
  server.handle(rpc.storeToken, ({ serviceAccount, token }) => storeToken(serviceAccount, token));
  server.handle(rpc.listItems, async ({ serviceAccount, vault }) => ({
    items: await listItems(serviceAccount, vault),
  }));
  server.handle(rpc.listFields, async ({ serviceAccount, vault, item }) => ({
    fields: await listFields(serviceAccount, vault, item),
  }));
  server.handle(rpc.testProject, async ({ project }) => ({
    results: (await resolveProject(project)).results,
  }));

  return registerSessionCredentials(server, projectFor);
}
