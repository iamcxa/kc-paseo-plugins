import assert from "node:assert/strict";
import { test } from "node:test";
import { answer, calls } from "./fakes.mjs";

const { importEnv } = await import("../server/env-import.ts");
const { createJobs } = await import("../server/jobs.ts");
const { readFields, storeToken } = await import("../server/onepassword.ts");

const TOKEN = 'ops_new"token';
const inArguments = (secret) => calls.some(({ args }) => args.join(" ").includes(secret));

test("a working token is saved through stdin, never as an argument", async () => {
  answer(({ args }) => args[0] === "vault" ? '[{"name":"dev"}]' : "");
  assert.deepEqual(await storeToken("team", ` ${TOKEN}\n`), { state: "ok", vaults: ["dev"] });
  assert.equal(calls.at(-1).file, "/usr/bin/security");
  assert.match(calls.at(-1).input, /-w "ops_new\\"token"\n$/);
  assert.ok(!inArguments("ops_new"));
});

test("a token that does not work is not saved", async () => {
  answer(() => { throw new Error("unauthorized"); });
  assert.equal((await storeToken("team", TOKEN)).state, "invalid");
  assert.ok(calls.every(({ file }) => file !== "/usr/bin/security"));
  for (const bad of ["other", "ops_".padEnd(128, "x"), "ops_a\nadd-generic-password"]) {
    await assert.rejects(storeToken("team", bad));
  }
});

test("reads use the saved token, not the host's own op settings", async () => {
  process.env.OP_CONNECT_HOST = "https://connect.example";
  process.env.OP_ACCOUNT = "other";
  answer(({ file }) => file === "/usr/bin/security" ? "ops_saved\n" : "value");
  assert.deepEqual({ ...await readFields("team", [{ name: "A", ref: "op://dev/app/A" }]) }, { A: "value" });
  assert.equal(calls.at(-1).env.OP_SERVICE_ACCOUNT_TOKEN, "ops_saved");
  assert.deepEqual(Object.keys(calls.at(-1).env).filter((key) => key.startsWith("OP_")), ["OP_SERVICE_ACCOUNT_TOKEN"]);
  assert.ok(!inArguments("ops_saved"));
});

const input = {
  accountId: "ACCOUNT", serviceAccount: "team", vault: "dev", title: "app env",
  entries: [{ name: "A", value: "secret-a" }],
};
const vault = (items) => ({ file, args }) => {
  if (file === "/usr/bin/security") return "ops_saved\n";
  if (args[0] === "item" && args[1] === "list") return JSON.stringify(items);
  if (args[0] === "vault") return '[{"id":"v1","name":"dev"},{"id":"v2","name":"other"}]';
  return '{"fields":[{"label":"A","reference":"op://dev/app env/A"}]}';
};

test("import writes to the project's vault as the person, with the values in stdin", async () => {
  process.env.OP_SERVICE_ACCOUNT_TOKEN = "ops_environment";
  answer(vault([]));
  assert.deepEqual(await importEnv(input), { variables: [{ name: "A", ref: "op://dev/app env/A" }] });
  const { args, env, input: item } = calls.at(-1);
  assert.equal(args[args.indexOf("--vault") + 1], "v1");
  assert.equal(args[args.indexOf("--account") + 1], "ACCOUNT");
  assert.ok(!Object.keys(env).some((key) => key.startsWith("OP_")));
  assert.equal(JSON.parse(item).fields[0].value, "secret-a");
  assert.ok(!inArguments("secret-a"));
});

test("import refuses a title the vault already has", async () => {
  answer(vault([{ id: "i1", title: "App Env" }]));
  assert.match((await importEnv(input)).error, /already exists/);
  assert.ok(!calls.some(({ args }) => args.includes("create")));
});

test("output op garbles after saving never reaches the client", async () => {
  const reply = vault([]);
  answer((call) => call.args.includes("create") ? "secret-a is not JSON" : reply(call));
  assert.deepEqual(await importEnv(input), { variables: [{ name: "A", ref: "op://dev/app env/A" }] });
});

test("a job that fails ends as lost", async () => {
  const jobs = createJobs("lost");
  const job = jobs.start(Promise.reject(new Error("failed")));
  await new Promise(setImmediate);
  assert.deepEqual(jobs.read(job), { result: "lost" });
});
