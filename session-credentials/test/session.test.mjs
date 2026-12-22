import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { answer, calls } from "./fakes.mjs";

const { registerSessionCredentials } = await import("../server/session-credentials.ts");

const AGENT = "agent-1";
const scope = { agentId: AGENT, workspaceId: "workspace-1" };
const secrets = { "op://dev/app/A": "value-a", "op://dev/app/B": "value-b" };
let project, agent, hooks, rpc, approve;

const open = (changes = {}) => hooks["agent.open.before"]({
  request: {
    purpose: "interactive", reason: "open", agentId: AGENT, workspaceId: scope.workspaceId, cwd: "/repo",
    env: { KEPT: "1" }, capabilities: { appendSystemPrompt: true }, ...changes,
  },
}, { signal: new AbortController().signal });

const paseo = {
  agents: {
    ref: () => ({
      refresh: async () => ({ agent }),
      reload: async () => {
        await open({ reason: "refresh" });
        return {};
      },
    }),
  },
};
const status = () => rpc["session.env"](scope, { paseo });

async function apply(names, revision) {
  revision ??= (await status()).revision;
  const { id } = rpc["session.env.apply"]({ ...scope, names, revision }, { paseo });
  for (;;) {
    const { result } = rpc["session.env.status"]({ id });
    if (result) return result;
    await new Promise(setImmediate);
  }
}

const windows = () => calls.filter(({ file }) => file === "/usr/bin/osascript");

beforeEach(() => {
  project = {
    root: "/repo", serviceAccount: "team", vault: "dev", prompt: "",
    variables: [{ name: "A", ref: "op://dev/app/A" }, { name: "B", ref: "op://dev/app/B" }],
  };
  agent = { id: AGENT, workspaceId: scope.workspaceId, cwd: "/repo", title: "Fix login", status: "idle" };
  approve = () => "true\n";
  hooks = {};
  rpc = {};
  registerSessionCredentials({
    addHook: (name, handler) => { hooks[name] = handler; },
    handle: ({ name }, handler) => { rpc[name] = handler; },
  }, async () => project);
  answer(({ file, args }) => {
    if (file === "/usr/bin/osascript") return approve();
    if (file === "/usr/bin/security") return "ops_token\n";
    if (args[0] === "read") return secrets[args.at(-1)];
    throw new Error(`Unexpected command: ${file} ${args}`);
  });
});

test("a new conversation gets no values, only the names it can ask for", async () => {
  const request = await open();
  assert.deepEqual(request.env, { KEPT: "1" });
  assert.match(request.appendSystemPrompt.join(), /not loaded in this session: A, B\./);
  assert.equal(calls.length, 0);
});

test("approval loads the chosen variable and nothing else", async () => {
  assert.equal(await apply(["A"]), "applied");
  const request = await open();
  assert.deepEqual(request.env, { KEPT: "1", A: "value-a" });
  assert.doesNotMatch(request.appendSystemPrompt.join(), /value-a/);
  assert.deepEqual((await status()).names, ["A"]);
});

test("anything but Allow loads nothing", async () => {
  for (const reply of [() => "false\n", () => "", () => { throw new Error("timed out"); }]) {
    approve = reply;
    assert.equal(await apply(["A"]), "cancelled");
    assert.deepEqual((await open()).env, { KEPT: "1" });
  }
});

test("only added variables ask again", async () => {
  await apply(["A"]);
  await apply(["A", "B"]);
  assert.equal(windows().length, 2);
  const { rows } = JSON.parse(windows()[1].args.at(-1));
  assert.deepEqual(rows.at(-1).lines.map(({ value }) => value), ["B"]);
  await apply(["B"]);
  assert.equal(windows().length, 2);
  assert.deepEqual((await open()).env, { KEPT: "1", B: "value-b" });
});

test("an approval ends when its reference, connection, project or workspace changes", async () => {
  await apply(["A"]);
  const approved = project;
  for (const changed of [
    { ...approved, variables: [{ name: "A", ref: "op://dev/app/B" }] },
    { ...approved, serviceAccount: "other" },
    { ...approved, root: "/other" },
    null,
  ]) {
    project = changed;
    assert.deepEqual((await open())?.env ?? { KEPT: "1" }, { KEPT: "1" });
  }
  project = approved;
  assert.deepEqual((await open({ workspaceId: "workspace-2" })).env, { KEPT: "1" });
});

test("another conversation and an archived one do not get the values", async () => {
  await apply(["A"]);
  assert.deepEqual((await open({ agentId: "agent-2" })).env, { KEPT: "1" });
  await hooks["agent.archive.after"]({ agent });
  assert.deepEqual((await open()).env, { KEPT: "1" });
});

test("a selection made before the settings changed is refused", async () => {
  const { revision } = await status();
  project = { ...project, variables: [{ name: "A", ref: "op://dev/app/B" }] };
  assert.equal(await apply(["A"], revision), "changed");
  assert.equal(windows().length, 0);
});

test("settings that change while the window is open are refused", async () => {
  approve = () => {
    project = { ...project, variables: [{ name: "A", ref: "op://dev/app/B" }] };
    return "true\n";
  };
  assert.equal(await apply(["A"]), "changed");
  assert.deepEqual((await open()).env, { KEPT: "1" });
});

test("a value 1Password cannot return is named, and the conversation still opens", async () => {
  project.variables.push({ name: "GONE", ref: "op://dev/app/GONE" });
  secrets["op://dev/app/GONE"] = Promise.reject(new Error("not found"));
  secrets["op://dev/app/GONE"].catch(() => {});
  assert.equal(await apply(["A", "GONE"]), "applied");
  assert.deepEqual((await open()).env, { KEPT: "1", A: "value-a" });
  assert.deepEqual((await status()).failed, ["GONE"]);
});

test("the window shows hidden characters, and its script parses", async () => {
  project.root = "/repo\u202e";
  await apply(["A"]);
  const [{ args }] = windows();
  assert.match(args.at(-1), /\\\\u\{202e\}/);
  assert.doesNotMatch(args.at(-1), /\u202e/);
  assert.equal(typeof new Function(`return ${args[3]}`)(), "function");
});

test("an open that Paseo already gave up on reads nothing", async () => {
  await apply(["A"]);
  calls.length = 0;
  const request = { purpose: "interactive", agentId: AGENT, workspaceId: scope.workspaceId, cwd: "/repo", capabilities: {} };
  assert.equal(await hooks["agent.open.before"]({ request }, { signal: AbortSignal.abort() }), undefined);
  assert.equal(calls.length, 0);
});
