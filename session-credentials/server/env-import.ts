import type { z } from "zod";
import type { importStatus as statusRpc, startImport as startRpc } from "../shared/config";
import { createJobs } from "./jobs";
import { createItem, listItems, vaultId } from "./onepassword";

type Status = z.output<typeof statusRpc.output>;
const jobs = createJobs<Status>();

async function run({ accountId, serviceAccount, vault, title, entries }: z.output<typeof startRpc.input>): Promise<Status> {
  try {
    // op:// references use the title, so it has to be unique in the vault.
    if ((await listItems(serviceAccount, vault)).some((item) => item.title.toLowerCase() === title.toLowerCase())) {
      return { state: "failed", message: `${title} already exists in this vault. If an earlier import saved it, use Add from 1Password. Otherwise choose another name.` };
    }
    const id = await vaultId(serviceAccount, vault);
    return { state: "saved", variables: await createItem(accountId, { id, name: vault }, title, entries) };
  } catch (error) {
    return { state: "failed", message: error instanceof Error ? error.message : "Could not save to 1Password." };
  }
}

export const startImport = (input: z.output<typeof startRpc.input>) => jobs.start(run(input));

export function importStatus(id: string): Status {
  const status = jobs.read(id);
  if (status === undefined) return { state: "failed", message: "The import was interrupted. Check 1Password before trying again." };
  return status ?? { state: "waiting" };
}
