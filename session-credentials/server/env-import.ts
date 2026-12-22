import type { z } from "zod";
import type { ImportResult, startImport } from "../shared/config";
import { createJobs } from "./jobs";
import { createItem, listItems, vaultId } from "./onepassword";

export const imports = createJobs<ImportResult>({ error: "The import was interrupted. Check 1Password before trying again." });

export async function importEnv({ accountId, serviceAccount, vault, title, entries }: z.output<typeof startImport.input>): Promise<ImportResult> {
  try {
    // op:// references use the title, so it has to be unique in the vault.
    if ((await listItems(serviceAccount, vault)).some((item) => item.title.toLowerCase() === title.toLowerCase())) {
      return { error: `${title} already exists in this vault. If an earlier import saved it, use Add from 1Password. Otherwise choose another name.` };
    }
    const id = await vaultId(serviceAccount, vault);
    return { variables: await createItem(accountId, { id, name: vault }, title, entries) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not save to 1Password." };
  }
}
