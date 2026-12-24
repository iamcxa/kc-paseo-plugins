import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const manifest = JSON.parse(read("paseo-plugin.json"));
const metadata = JSON.parse(read("package.json"));
const overview = read("OVERVIEW.md");
const [{ files }] = JSON.parse(execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
  cwd: root,
  encoding: "utf8",
}));

if (!manifest.id || !manifest.description?.trim()) {
  throw new Error("Manifest needs a plugin ID and a description.");
}
if (metadata.name !== "paseo-session-credentials" || metadata.description !== manifest.description) {
  throw new Error("Package name and description must match the market listing.");
}
if (!Array.isArray(manifest.media) || !manifest.media.some((path) => /\.(png|jpe?g|webp|gif)$/i.test(path))) {
  throw new Error("Manifest needs an interface screenshot.");
}
if (!overview.trim() || /\b(?:paseo plugin add|npm (?:install|i))\b/i.test(overview)) {
  throw new Error("Overview must describe the plugin without installation commands.");
}

const source = ["client", "server", "shared"].flatMap((directory) =>
  readdirSync(join(root, directory), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).replaceAll(sep, "/")),
);
const packed = new Set(files.map(({ path }) => path));
const expected = [
  "paseo-plugin.json", "index.client.tsx", "index.server.ts", "README.md", "OVERVIEW.md",
  ...manifest.media, ...source,
];
if (manifest.icon) expected.push(manifest.icon);
const missing = expected.filter((path) => !packed.has(path));
if (missing.length) throw new Error(`Missing from package: ${missing.join(", ")}`);
console.log(`Verified ${packed.size} packaged files, including both runtime entries and the listing image.`);
