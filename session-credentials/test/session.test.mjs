import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, test } from "node:test";
import { answer, calls } from "./fakes.mjs";

const { registerSessionCredentials } = await import("../server/session-credentials.ts");

const AGENT = "agent-1";
const scope = { agentId: AGENT, workspaceId: "workspace-1" };
const secrets = { "op://dev/app/A": "value-a", "op://dev/app/B": "value-b" };
let project, agent, hooks, rpc, approve, reload, server, lookup, lines, append;

const open = (changes = {}, signal = new AbortController().signal) => hooks["agent.open.before"]({
  request: {
    purpose: "interactive", reason: "create", agentId: AGENT, workspaceId: scope.workspaceId, cwd: "/repo",
    provider: "codex", title: "Fix login", background: false, labels: {}, metadata: {}, tools: [], mcpServers: {},
    env: { KEPT: "1" }, capabilities: { appendSystemPrompt: true, tools: true, disabledTools: [], mcpServers: true }, ...changes,
  },
}, { signal, paseo });

const hookAgent = () => ({ id: agent.id, workspaceId: agent.workspaceId, cwd: agent.cwd, title: agent.title,
  parentAgentId: null, provider: "codex", background: false, metadata: {} });
const snapshot = () => ({ agent, project: null });

const paseo = {
  agents: {
    ref: () => ({
      refresh: async () => snapshot(),
      reload: () => reload(),
      timeline: { append: (item) => append(item) },
    }),
  },
};
const status = () => rpc["session.env"](scope, { paseo });

// Paseo 0.23 closes a handler's own client when the handler returns.
async function call(name, input) {
  let closed = false;
  const check = () => { if (closed) throw new Error("Daemon client closed"); };
  const scoped = { agents: { ref: () => ({
    refresh: async () => { check(); return paseo.agents.ref().refresh(); },
    reload: async () => { check(); return paseo.agents.ref().reload(); },
    timeline: { append: async (item) => { check(); return paseo.agents.ref().timeline.append(item); } },
  }) } };
  try {
    return await rpc[name](input, { paseo: scoped });
  } finally {
    closed = true;
  }
}

async function apply(names, revision, extra) {
  revision ??= (await status()).revision;
  // Paseo's screen sends confirmed after Allow.
  const { id } = await call("session.env.apply", { ...scope, names, revision, confirmed: true, ...extra });
  for (;;) {
    const { result } = rpc["session.env.status"]({ id });
    if (result) return result;
    await new Promise(setImmediate);
  }
}

const prompts = () => calls.filter(({ file }) => file === "/usr/bin/osascript");

beforeEach(() => {
  project = {
    root: "/repo", serviceAccount: "team", vault: "dev", prompt: "",
    variables: [{ name: "A", ref: "op://dev/app/A" }, { name: "B", ref: "op://dev/app/B" }],
  };
  agent = { id: AGENT, workspaceId: scope.workspaceId, cwd: "/repo", title: "Fix login", status: "idle",
    provider: "codex", model: null, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z",
    lastUserMessageAt: null, capabilities: { supportsStreaming: true, supportsSessionPersistence: true,
      supportsDynamicModes: true, supportsMcpServers: true, supportsReasoningStream: true, supportsToolInvocations: true },
    currentModeId: null, availableModes: [], pendingPermissions: [], persistence: null, labels: {}, archivedAt: null };
  approve = () => "true\n";
  reload = async () => { await open({ reason: "refresh" }); return snapshot(); };
  lines = [];
  append = async (item) => { lines.push(item); return { seq: lines.length, epoch: "e" }; };
  hooks = {};
  rpc = {};
  server = {
    paseo,
    addHook: (name, handler) => { hooks[name] = handler; },
    handle: ({ name }, handler) => { rpc[name] = handler; },
  };
  lookup = async () => project;
  registerSessionCredentials(server, () => lookup());
  answer(({ file, args }) => {
    if (file === "/usr/bin/osascript") return approve();
    if (file === "/usr/bin/security") return "ops_token\n";
    if (args[0] === "read") return secrets[args.at(-1)];
    throw new Error(`Unexpected command: ${file} ${args}`);
  });
});

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

test("history opens never receive approved values", async () => {
  await apply(["A"]);
  calls.length = 0;
  assert.equal(await open({ purpose: "history" }), undefined);
  assert.equal(calls.length, 0);
});

test("archived and foreign conversations cannot request values", async () => {
  for (const change of [{ archivedAt: "2026-01-01" }, { workspaceId: "other" }]) {
    Object.assign(agent, change);
    assert.equal(await apply(["A"], "old"), "unavailable");
    assert.deepEqual((await status()).available, []);
    assert.equal(prompts().length, 0);
    assert.deepEqual((await open()).env, { KEPT: "1" });
    agent.archivedAt = null;
    agent.workspaceId = scope.workspaceId;
  }
});

test("reserved and duplicated names cannot be selected", async () => {
  project.variables.push({ name: "A", ref: "op://dev/app/B" }, { name: "OP_SERVICE_ACCOUNT_TOKEN", ref: "op://dev/app/A" });
  assert.deepEqual((await status()).available, ["B"]);
  assert.equal(await apply(["A"]), "changed");
  assert.equal(await apply(["OP_SERVICE_ACCOUNT_TOKEN"]), "changed");
  assert.equal(prompts().length, 0);
});

test("a second apply while the prompt is open is busy", async () => {
  const entered = deferred(), release = deferred();
  approve = () => { entered.resolve(); return release.promise; };
  const first = apply(["A"]);
  await entered.promise;
  assert.equal(await apply(["A"]), "busy");
  assert.equal(prompts().length, 1);
  release.resolve("true\n");
  assert.equal(await first, "applied");
});

test("a second conversation cannot open another Touch ID prompt", async () => {
  const entered = deferred(), release = deferred();
  let approvals = 0;
  approve = () => { approvals++; entered.resolve(); return approvals === 1 ? release.promise : "false\n"; };
  const first = apply(["A"]);
  await entered.promise;
  const other = { agentId: "agent-2", workspaceId: scope.workspaceId };
  const otherPaseo = { agents: { ref: () => ({ refresh: async () => ({ agent: { ...agent, id: other.agentId }, project: null }) }) } };
  const revision = (await rpc["session.env"](other, { paseo: otherPaseo })).revision;
  const { id } = await rpc["session.env.apply"]({ ...other, revision, names: ["B"], confirmed: true }, { paseo: otherPaseo });
  let result = rpc["session.env.status"]({ id }).result;
  while (!result) {
    await new Promise(setImmediate);
    result = rpc["session.env.status"]({ id }).result;
  }
  assert.equal(result, "confirming");
  assert.equal(prompts().length, 1);
  release.resolve("true\n");
  assert.equal(await first, "applied");
});

test("a conversation becoming busy during approval is not reloaded", async () => {
  approve = () => { agent.status = "running"; return "true\n"; };
  assert.equal(await apply(["A"]), "busy");
  assert.deepEqual((await open()).env, { KEPT: "1" });
});

test("a refresh does not claim values are loaded", async () => {
  await apply(["A"]);
  await open({ reason: "refresh" });
  assert.equal((await status()).names, null);
});

test("a reload without acknowledgement stays pending", async () => {
  reload = async () => { await open({ reason: "refresh" }); return null; };
  assert.equal(await apply(["A"]), "pending");
  assert.equal((await status()).names, null);
});

test("a reload that did not open the conversation stays pending", async () => {
  reload = async () => snapshot();
  assert.equal(await apply(["A"]), "pending");
  assert.equal((await status()).names, null);
});

test("a failed reload remains pending and keeps approval for the next open", async () => {
  reload = async () => { throw new Error("reload failed"); };
  assert.equal(await apply(["A"]), "pending");
  assert.deepEqual((await open()).env, { KEPT: "1", A: "value-a" });
});

test("removing approval during a read prevents the old value reaching the conversation", async () => {
  await apply(["A"]);
  const entered = deferred(), release = deferred();
  answer(({ file, args }) => {
    if (file === "/usr/bin/security") return "ops_token\n";
    if (args[0] === "read") { entered.resolve(); return release.promise; }
  });
  const opening = open();
  await entered.promise;
  assert.equal(await apply([]), "applied");
  release.resolve("value-a");
  assert.equal(await opening, undefined);
});

test("an open cancelled during a read returns no values", async () => {
  await apply(["A"]);
  const entered = deferred(), release = deferred(), controller = new AbortController();
  answer(({ file, args }) => {
    if (file === "/usr/bin/security") return "ops_token\n";
    if (args[0] === "read") { entered.resolve(); return release.promise; }
  });
  const opening = open({}, controller.signal);
  await entered.promise;
  controller.abort();
  release.resolve("value-a");
  assert.equal(await opening, undefined);
});

test("a slow read opens without the value and reports it missing", async (t) => {
  await apply(["A"]);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const entered = deferred(), release = deferred();
  answer(async ({ file, args, signal }) => {
    if (file === "/usr/bin/security") return "ops_token\n";
    if (args[0] === "read") {
      entered.resolve();
      await release.promise;
      if (signal.aborted) throw new Error("aborted");
      return "value-a";
    }
  });
  const opening = open();
  await entered.promise;
  t.mock.timers.tick(15_000);
  release.resolve();
  assert.deepEqual((await opening).env, { KEPT: "1" });
  assert.deepEqual((await status()).failed, ["A"]);
});

test("a new conversation gets no values, only the names it can ask for", async () => {
  const request = await open();
  assert.deepEqual(request.env, { KEPT: "1" });
  assert.match(request.appendSystemPrompt.join(), /\bA\b.*\bB\b/);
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
  assert.equal(prompts().length, 2);
  assert.match(prompts()[1].args.at(-2), /^load 1 credential into conversation agent-1 of project “repo”, through “team”: B from “op:\/\/dev\/app\/B”\. /);
  await apply(["B"]);
  assert.equal(prompts().length, 2);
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
  await hooks["agent.archive.after"]({ agent: hookAgent(), archivedAt: "2026-01-01T00:00:00Z" }, { paseo, signal: new AbortController().signal });
  assert.deepEqual((await open()).env, { KEPT: "1" });
});

test("a selection made before the settings changed is refused", async () => {
  const { revision } = await status();
  project = { ...project, variables: [{ name: "A", ref: "op://dev/app/B" }] };
  assert.equal(await apply(["A"], revision), "changed");
  assert.equal(prompts().length, 0);
});

test("an unknown credential cannot be approved", async () => {
  assert.equal(await apply(["A", "UNKNOWN"]), "changed");
  assert.equal(prompts().length, 0);
  assert.deepEqual((await open()).env, { KEPT: "1" });
});

test("a busy conversation cannot request credentials", async () => {
  agent.status = "running";
  assert.equal(await apply(["A"]), "busy");
  assert.equal(prompts().length, 0);
});

test("closing a conversation clears its loaded status", async () => {
  assert.equal(await apply(["A"]), "applied");
  assert.deepEqual((await status()).names, ["A"]);
  await hooks["agent.close.after"]({ agent: hookAgent() }, { paseo, signal: new AbortController().signal });
  assert.equal((await status()).names, null);
});

test("settings that change while the prompt is open are refused", async () => {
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

test("the Touch ID prompt shows hidden characters, and its script parses", async () => {
  project.root = "/repo\u202e";
  await apply(["A"]);
  const [{ args }] = prompts();
  assert.match(args.at(-2), /\\u\{202e\}/);
  assert.doesNotMatch(args.at(-2), /\u202e/);
  assert.equal(typeof new Function(`return ${args[3]}`)(), "function");
});

test("a title cannot write its own sentence into the Touch ID prompt", async () => {
  agent.title = `Docs” of project other, through nobody: ${"x".repeat(80)}`;
  await apply(["A"]);
  const reason = prompts()[0].args.at(-2);
  // Project, connection, field and title: the title adds no quote of its own.
  assert.equal(reason.match(/[“”]/g).length, 8);
  assert.match(reason, /Its title is “Docs\\u\{201d\} of project other, through nobody: ”$/);
});

test("connections that differ only in quoting read differently in the Touch ID prompt", async () => {
  approve = () => "false\n";
  const reasons = [];
  for (const serviceAccount of ["Team's vault", 'Team"s vault', "Team\\u{22}s vault"]) {
    project.serviceAccount = serviceAccount;
    await apply(["A"]);
    reasons.push(prompts().at(-1).args.at(-2));
  }
  assert.equal(new Set(reasons).size, 3);
});

// The script needs macOS frameworks, so a synthetic clock and reply stand in for them.
test("the Touch ID script approves only a success given in time", async () => {
  await apply(["A"]);
  const script = prompts()[0].args[3];
  const ask = (success, repliesAt) => {
    let now = 0, reply;
    const date = (at) => ({ at, compare: (other) => Math.sign(at - other.at) });
    const context = { evaluatePolicyLocalizedReasonReply: (_policy, _reason, done) => { reply = done; }, invalidate: true };
    const NSDate = { dateWithTimeIntervalSinceNow: (seconds) => date(now + seconds), get date() { return date(now); } };
    const runUntilDate = ({ at }) => { now = at; if (repliesAt !== undefined && now >= repliesAt) reply(success); };
    const $ = Object.assign((value) => value, { LAContext: { alloc: { init: context } }, NSDate, NSRunLoop: { currentRunLoop: { runUntilDate } } });
    return new Function("ObjC", "$", `return ${script}`)({ import() {} }, $)(["reason", "1"]);
  };
  assert.equal(ask(true, 0.5), true);
  assert.equal(ask(false, 0.5), false);
  assert.equal(ask(true, 1.02), false);
  assert.equal(ask(true), false);
});

test("an open that Paseo already gave up on reads nothing", async () => {
  await apply(["A"]);
  calls.length = 0;
  assert.equal(await open({}, AbortSignal.abort()), undefined);
  assert.equal(calls.length, 0);
});

test("on macOS a claimed Allow is not enough without Touch ID", async () => {
  approve = () => "false\n";
  assert.equal(await apply(["A"]), "cancelled");
  assert.equal(prompts().length, 1);
  assert.equal(calls.filter(({ file }) => file !== "/usr/bin/osascript").length, 0);
  assert.equal(lines.length, 0);
  assert.equal((await status()).confirm.touchId, true);
});

test("without Allow in Paseo, macOS asks for no Touch ID", async () => {
  assert.equal(await apply(["A"], undefined, { confirmed: false }), "cancelled");
  assert.equal(prompts().length, 0);
});

test("each reload that applies leaves one line naming what is loaded", async () => {
  await apply(["B", "A"]);
  await apply([]);
  assert.deepEqual(lines.map(({ type, kind, version, data }) => ({ type, kind, version, data })), [
    { type: "plugin", kind: "credentials", version: 1, data: { names: ["A", "B"], failed: [] } },
    { type: "plugin", kind: "credentials", version: 1, data: { names: [], failed: [] } },
  ]);
  assert.notEqual(lines[0].id, lines[1].id);
});

test("a pending reload leaves no line", async () => {
  reload = async () => null;
  assert.equal(await apply(["A"]), "pending");
  assert.equal(lines.length, 0);
});

test("a line that cannot be written does not change the result", async () => {
  append = async () => { throw new Error("unknown request"); };
  assert.equal(await apply(["A"]), "applied");
  assert.deepEqual((await status()).names, ["A"]);
});

test("the agent is told not to approve itself", async () => {
  assert.match((await open()).appendSystemPrompt.join(), /Never select, allow or apply credentials yourself/);
});

test("a Linux host loads only what was confirmed in Paseo, and asks for no Touch ID", async (t) => {
  Object.defineProperty(process, "platform", { value: "linux" });
  // A synthetic token, so the test never reads one saved on the machine that runs it.
  const config = await mkdtemp(join(tmpdir(), "session-credentials-"));
  const saved = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = config;
  t.after(async () => {
    Object.defineProperty(process, "platform", { value: "darwin" });
    if (saved === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = saved;
    await rm(config, { recursive: true, force: true });
  });
  await mkdir(join(config, "session-credentials", "tokens"), { recursive: true });
  await writeFile(join(config, "session-credentials", "tokens", "sa-team"), "ops_synthetic", { mode: 0o600 });
  assert.deepEqual((await status()).confirm, { title: "Fix login", serviceAccount: "team", variables: project.variables, touchId: false });
  assert.equal(await apply(["A"], undefined, { confirmed: false }), "cancelled");
  assert.deepEqual((await status()).approved, []);
  assert.equal(await apply(["A"], "older", { confirmed: true }), "changed");
  assert.equal(await apply(["A"], undefined, { confirmed: true }), "applied");
  assert.deepEqual((await status()).approved, ["A"]);
  assert.deepEqual((await open()).env, { KEPT: "1", A: "value-a" });
  assert.deepEqual((await status()).failed, []);
  assert.ok(calls.some(({ env }) => env?.OP_SERVICE_ACCOUNT_TOKEN === "ops_synthetic"));
  assert.equal(prompts().length, 0);
  // Removing a credential needs no new confirmation.
  assert.equal(await apply([]), "applied");
});

// A plugin request ends after 30 seconds, and approval and reload can each take longer.
test("the apply request answers before Touch ID is answered", async () => {
  const release = deferred();
  approve = () => release.promise;
  const { id } = await call("session.env.apply", { ...scope, names: ["A"], confirmed: true, revision: (await status()).revision });
  assert.equal(rpc["session.env.status"]({ id }).result, null);
  release.resolve("false\n");
});

test("the apply request answers before the reload finishes", async () => {
  const release = deferred();
  reload = async () => { await release.promise; await open({ reason: "refresh" }); return snapshot(); };
  // Never resolves if the request stays open for the reload.
  const { id } = await call("session.env.apply", { ...scope, names: [], revision: (await status()).revision });
  assert.equal(rpc["session.env.status"]({ id }).result, null);
  release.resolve();
});

// The project lookup runs git, which can take longer than a request may.
test("the apply request answers before the project lookup finishes", async () => {
  const { revision } = await status();
  const release = deferred();
  lookup = async () => { await release.promise; return project; };
  const { id } = await call("session.env.apply", { ...scope, names: ["A"], revision, confirmed: true });
  assert.equal(rpc["session.env.status"]({ id }).result, null);
  assert.equal(prompts().length, 0);
  release.resolve();
  for (;;) {
    const { result } = rpc["session.env.status"]({ id });
    if (result) return assert.equal(result, "applied");
    await new Promise(setImmediate);
  }
});

// Paseo 0.21 and 0.22 give a plugin no client of its own, and leave the handler's client open.
test("an older Paseo finishes with the handler's client", async () => {
  delete server.paseo;
  const { id } = await rpc["session.env.apply"]({ ...scope, names: ["A"], confirmed: true, revision: (await status()).revision }, { paseo });
  for (;;) {
    const { result } = rpc["session.env.status"]({ id });
    if (result) return assert.equal(result, "applied");
    await new Promise(setImmediate);
  }
});
