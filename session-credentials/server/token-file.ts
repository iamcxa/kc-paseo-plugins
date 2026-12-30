import { randomUUID } from "node:crypto";
import { chmod, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";

// The XDG specification says to ignore a relative XDG_CONFIG_HOME.
function directory() {
  const set = process.env.XDG_CONFIG_HOME;
  const base = set && isAbsolute(set) ? set : join(homedir(), ".config");
  return join(base, "session-credentials", "tokens");
}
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
  // Without the prefix of a token file, so it is never the file of another connection.
  const staging = join(directory(), `tmp-${randomUUID()}`);
  try {
    await mkdir(directory(), { recursive: true, mode: 0o700 });
    await chmod(directory(), 0o700);
    await writeFile(staging, token, { mode: 0o600, flag: "wx" });
    await rename(staging, file);
  } catch {
    await rm(staging, { force: true }).catch(() => {});
    throw new Error("Could not save the token on the Paseo host.");
  }
}
