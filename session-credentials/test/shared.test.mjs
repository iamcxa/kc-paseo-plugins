import assert from "node:assert/strict";
import { test } from "node:test";
import { parseEnv } from "../shared/env.ts";
import { defaultName, finder, nameError, sourceOf } from "../shared/names.ts";

test("parseEnv reads quotes, comments, exports and multiline values", () => {
  const text = [
    "# comment", "A=1", "export B = two words # note", 'C="x # y\\nz"', "D='raw\\n'", "E=", "F=a#b",
    'G="line1', 'NOT_A_NAME=line2"', "A=3", "9BAD=x", "H=postgres://u:p@h/db?x=1", "I=# only a comment",
  ].join("\r\n");
  assert.deepEqual(Object.fromEntries(parseEnv(text).map(({ name, value }) => [name, value])), {
    A: "3", B: "two words", C: "x # y\nz", D: "raw\\n", E: "", F: "a#b",
    G: "line1\r\nNOT_A_NAME=line2", H: "postgres://u:p@h/db?x=1", I: "",
  });
});

test("parseEnv keeps backslashes that are not escapes", () => {
  const text = ["A=", '"C:', String.raw`\data\$x \"q\""`, "\nB=`one\ntwo`"].join("");
  assert.deepEqual(parseEnv(text), [{ name: "A", value: String.raw`C:\data$x "q"` }, { name: "B", value: "one\ntwo" }]);
});

test("defaultName keeps the field name unless it cannot identify the secret", () => {
  assert.equal(defaultName("Netlify", "ABC"), "ABC");
  assert.equal(defaultName("Netlify", "api_key"), "api_key");
  assert.equal(defaultName("Netlify", "credential"), "NETLIFY_CREDENTIAL");
  assert.equal(defaultName("SENTRY_TOKEN", "password"), "SENTRY_TOKEN");
  assert.equal(defaultName("1st app", "site id"), "_1ST_APP_SITE_ID");
});

test("nameError refuses bad, reserved and used names", () => {
  assert.equal(nameError("XYZ", ["ABC"]), null);
  for (const name of ["", "9A", "A-B", "PATH", "OP_SERVICE_ACCOUNT_TOKEN", "ABC"]) assert.ok(nameError(name, ["ABC"]), name);
});

test("sourceOf hides the vault and section", () => {
  assert.deepEqual(sourceOf("op://dev/netlify/Section_x/TOKEN"), { item: "netlify", field: "TOKEN" });
});

test("finder follows a queued rename, and never lands on another variable of the same field", () => {
  const [first, second, other] = ["FIRST", "SECOND", "OTHER"].map((name) => ({ name, ref: name === "OTHER" ? "op://dev/app/B" : "op://dev/app/A" }));
  const shown = [first, second, other];
  const find = finder(shown, first);
  assert.equal(find(shown), 0);
  assert.equal(find([other, second, { ...first, name: "RENAMED" }]), 2);
  assert.equal(find([second, other]), -1);
  assert.equal(finder(shown, second)([second, other]), 0);
});
