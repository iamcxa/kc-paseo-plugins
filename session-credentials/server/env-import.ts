import { randomUUID } from "node:crypto";
import type { z } from "zod";
import type { importStatus as statusRpc, startImport as startRpc } from "../shared/config";
import { createItem, listItems, vaultId } from "./onepassword";

type Status = z.output<typeof statusRpc.output>;
const jobs = new Map<string, Status>();

async function run({ accountId, serviceAccount, vault, title, entries }: z.output<typeof startRpc.input>): Promise<Status> {
  try {
    // op:// references use the title, so it has to be unique in the vault.
    if ((await listItems(serviceAccount, vault)).some((item) => item.title.toLowerCase() === title.toLowerCase())) {
      return { state: "failed", message: `${title} already exists in this vault. Choose another item name.` };
    }
    const id = await vaultId(serviceAccount, vault);
    return { state: "saved", variables: await createItem(accountId, { id, name: vault }, title, entries) };
  } catch (error) {
    return { state: "failed", message: error instanceof Error ? error.message : "Could not save to 1Password." };
  }
}

export function startImport(input: z.output<typeof startRpc.input>): string {
  const id = randomUUID();
  jobs.set(id, { state: "waiting" });
  void run(input).then((status) => {
    jobs.set(id, status);
    setTimeout(() => jobs.delete(id), 10 * 60_000).unref();
  });
  return id;
}

export function importStatus(id: string): Status {
  return jobs.get(id) ?? { state: "failed", message: "The import was interrupted. Check 1Password before trying again." };
}
