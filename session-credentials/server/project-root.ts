import { execCommand } from "@getpaseo/plugin/server";
import { realpath } from "node:fs/promises";
import { dirname } from "node:path";

async function git(cwd: string, ...args: string[]) {
  const { stdout } = await execCommand("/usr/bin/git", ["-C", cwd, ...args], {
    timeout: 30_000,
    maxBuffer: 4 * 1024 * 1024,
  });
  return stdout.trim();
}

export async function mainCheckout(cwd: string): Promise<string | null> {
  try {
    const root = dirname(await git(cwd, "rev-parse", "--path-format=absolute", "--git-common-dir"));
    const top = await realpath(await git(cwd, "rev-parse", "--show-toplevel"));
    // Only accept worktrees registered by the repository that owns the mapping.
    const paths = (await git(root, "worktree", "list", "--porcelain"))
      .split("\n")
      .filter((line) => line.startsWith("worktree "))
      .map((line) => line.slice("worktree ".length));
    const registered = await Promise.all(paths.map((path) => realpath(path).catch(() => path)));
    return registered.includes(top) ? root : null;
  } catch {
    return null;
  }
}

/** The distinct main checkouts behind these paths. Paths outside Git are left out. */
export async function projectRoots(paths: string[]): Promise<string[]> {
  const roots = new Set<string>();
  const queue = [...paths];
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let path = queue.pop(); path !== undefined; path = queue.pop()) {
      const root = await mainCheckout(path);
      if (root) roots.add(root);
    }
  }));
  return [...roots].sort();
}
