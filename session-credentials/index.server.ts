import type { PluginServerContext } from "@getpaseo/plugin/server";
import { importEnv, imports } from "./server/env-import";
import { listAccounts, listFields, listItems, readFields, storeToken, tokenStatus } from "./server/onepassword";
import { mainCheckout, projectRoots } from "./server/project-root";
import { registerSessionCredentials } from "./server/session-credentials";
import * as rpc from "./shared/config";

export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(rpc.settingsDocument);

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
  server.handle(rpc.checkField, async ({ serviceAccount, ref }) => ({
    ok: "FIELD" in await readFields(serviceAccount, [{ name: "FIELD", ref }]),
  }));

  server.handle(rpc.projectRoots, async ({ paths }) => ({ roots: await projectRoots(paths) }));
  server.handle(rpc.listAccounts, async () => ({ accounts: await listAccounts() }));
  server.handle(rpc.startImport, (input) => imports.start(importEnv(input)));
  server.handle(rpc.importStatus, imports.read);

  registerSessionCredentials(server, projectFor);
  // Paseo removes the registrations when the plugin stops.
  return () => {};
}
