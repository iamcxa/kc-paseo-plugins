// Packs a plugin as committed at HEAD, installs the packed files into a throwaway Paseo host and checks that it runs.
// Usage: node .github/scripts/install-plugin.mjs <plugin-folder> [paseo-version]
// The version defaults to the minimum in the plugin's requirements.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [folder, requested] = process.argv.slice(2);
if (!folder) throw new Error("Usage: node .github/scripts/install-plugin.mjs <plugin-folder> [paseo-version]");

const work = mkdtempSync(join(tmpdir(), "paseo-install-"));
const home = join(work, "home");
const cli = join(work, "cli/node_modules/.bin/paseo");
// Nothing may point the CLI at the developer's own Paseo host.
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("PASEO_")));
const run = (command, args, cwd) => execFileSync(command, args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const paseo = (...args) => run(cli, [...args, "--home", home]);

const port = await new Promise((resolve, reject) => {
  const server = createServer().once("error", reject).listen(0, "127.0.0.1", () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});

// An interrupted command throws, so the host below is still stopped.
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => {});

let started = false;
try {
  const root = run("git", ["rev-parse", "--show-toplevel"]).trim();
  run("git", ["clone", "--quiet", "--no-local", root, join(work, "repo")]);
  const plugin = join(work, "repo", folder);
  const { id, requirements } = JSON.parse(readFileSync(join(plugin, "paseo-plugin.json"), "utf8"));
  const minimum = /^>=(\d+\.\d+\.\d+)$/.exec(requirements?.paseo ?? "")?.[1];
  const version = requested ?? minimum;
  if (!version) throw new Error("requirements.paseo must have the form >=X.Y.Z.");
  const [{ filename }] = JSON.parse(run("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", work], plugin));
  run("tar", ["-xzf", join(work, filename), "-C", work]);

  run("npm", ["install", "--prefix", join(work, "cli"), "--no-audit", "--no-fund", `@getpaseo/cli@${version}`]);
  paseo("daemon", "config", "set", "daemon.listen", `127.0.0.1:${port}`, "--string");
  paseo("daemon", "config", "set", "daemon.relay.enabled", "false");
  paseo("daemon", "config", "set", "pluginsEnabled", "true");
  started = true;
  paseo("daemon", "start", "--timeout", "180");
  paseo("plugin", "install", join(work, "package"), "--json");
  const row = JSON.parse(paseo("plugin", "ls", "--json")).find((entry) => entry.id === id);
  if (row?.status !== "running" || row.error) throw new Error(`${id} did not load: ${JSON.stringify(row)}`);
  console.log(`${id} runs on Paseo ${paseo("--version").trim()}.`);
} catch (error) {
  console.error(error.message);
  if (started) {
    try {
      console.error(readFileSync(join(home, "daemon.log"), "utf8").split("\n").slice(-100).join("\n"));
    } catch {}
  }
  process.exitCode = 1;
} finally {
  try {
    if (started) paseo("daemon", "stop");
    rmSync(work, { recursive: true, force: true });
  } catch (error) {
    console.error(`Could not stop the throwaway host in ${home}: ${error.message}`);
    process.exitCode = 1;
  }
}
