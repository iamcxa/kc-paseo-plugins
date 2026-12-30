import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { answer, calls } from "./fakes.mjs";

Object.defineProperty(process, "platform", { value: "linux" });
const config = await mkdtemp(join(tmpdir(), "session-credentials-"));
process.env.XDG_CONFIG_HOME = config;
after(() => rm(config, { recursive: true, force: true }));

const { readFields, storeToken, tokenStatus } = await import("../server/onepassword.ts");

const directory = join(config, "session-credentials", "tokens");
const mode = async (path) => (await stat(path)).mode & 0o777;
const working = ({ args, env }) => args[0] === "vault" ? '[{"name":"dev"}]' : env.OP_SERVICE_ACCOUNT_TOKEN;
const read = async (account) => (await readFields(account, [{ name: "A", ref: "op://dev/app/A" }])).A;

test("a token is kept in a file only the user can read, and reads use it", async () => {
  answer(working);
  assert.equal((await tokenStatus("team")).state, "missing");
  assert.deepEqual(await storeToken("team", " ops_saved\n"), { state: "ok", vaults: ["dev"] });
  assert.equal(await mode(directory), 0o700);
  assert.equal(await mode(join(directory, "sa-team")), 0o600);
  assert.equal((await tokenStatus("team")).state, "ok");
  assert.equal(await read("team"), "ops_saved");
  assert.ok(calls.every(({ file, args }) => file !== "/usr/bin/security" && !args.join(" ").includes("ops_saved")));
});

test("a token that does not work does not replace one that does", async () => {
  answer(working);
  await storeToken("team", "ops_saved");
  answer(() => { throw new Error("unauthorized"); });
  assert.equal((await storeToken("team", "ops_bad")).state, "invalid");
  answer(working);
  assert.equal(await read("team"), "ops_saved");
});

test("a connection name cannot leave the token directory", async () => {
  answer(working);
  for (const account of ["..", "../escape", "a/b"]) {
    await storeToken(account, "ops_saved");
    assert.equal(await read(account), "ops_saved");
  }
  assert.deepEqual(await readdir(config), ["session-credentials"]);
  assert.ok((await readdir(directory, { withFileTypes: true })).every((entry) => entry.isFile()));
});

test("saving a connection leaves every other connection's token", async () => {
  answer(working);
  const other = `team.${process.pid}.tmp`;
  await storeToken(other, "ops_other");
  await storeToken("team", "ops_saved");
  assert.equal(await read(other), "ops_other");
});

// The XDG specification says to ignore a relative value, which would put the token under the working directory.
test("a relative XDG_CONFIG_HOME is ignored", async (t) => {
  const cwd = process.cwd(), home = process.env.HOME;
  const elsewhere = await mkdtemp(join(tmpdir(), "session-credentials-"));
  process.chdir(elsewhere);
  process.env.HOME = join(elsewhere, "home");
  process.env.XDG_CONFIG_HOME = "relative";
  t.after(async () => {
    process.chdir(cwd);
    process.env.HOME = home;
    process.env.XDG_CONFIG_HOME = config;
    await rm(elsewhere, { recursive: true, force: true });
  });
  answer(working);
  await storeToken("team", "ops_saved");
  assert.deepEqual(await readdir(elsewhere), ["home"]);
  assert.equal(await mode(join(elsewhere, "home", ".config", "session-credentials", "tokens", "sa-team")), 0o600);
});
