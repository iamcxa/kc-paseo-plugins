import { chmod, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const directory = () => join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "session-credentials", "tokens");
// The prefix keeps a name such as ".." a file name.
const fileFor = (account: string) => join(directory(), `sa-${encodeURIComponent(account)}`);

export async function readTokenFile(account: string, signal?: AbortSignal) {
  try {
    return (await readFile(fileFor(account), { encoding: "utf8", signal })).trim() || null;
  } catch {
    return null;
  }
}

/** Only this user can read the file. It is not encrypted. */
export async function writeTokenFile(account: string, token: string) {
  const file = fileFor(account);
  const staging = `${file}.${process.pid}.tmp`;
  try {
    await mkdir(directory(), { recursive: true, mode: 0o700 });
    await chmod(directory(), 0o700);
    await rm(staging, { force: true });
    await writeFile(staging, token, { mode: 0o600, flag: "wx" });
    await rename(staging, file);
  } catch {
    await rm(staging, { force: true }).catch(() => {});
    throw new Error("Could not save the token on the Paseo host.");
  }
}
