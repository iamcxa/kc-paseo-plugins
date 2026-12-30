import { execCommand } from "@getpaseo/plugin/server";
import { basename } from "node:path";
import type { Variable } from "../shared/config";
import { visible } from "../shared/names";

const APPROVAL_SECONDS = 120;

// JavaScript for osascript. A program that calls the plugin can claim a click in Paseo, but it cannot give a
// fingerprint or type the login password.
const script = `function run([reason, seconds]) {
  ObjC.import("LocalAuthentication");
  const context = $.LAContext.alloc.init;
  let done = false;
  let allowed = false;
  const until = $.NSDate.dateWithTimeIntervalSinceNow(Number(seconds));
  // 2 is deviceOwnerAuthentication: Touch ID, or the login password where Touch ID cannot be used.
  context.evaluatePolicyLocalizedReasonReply(2, $(reason), (success) => {
    allowed = success && $.NSDate.date.compare(until) < 0;
    done = true;
  });
  while (!done && $.NSDate.date.compare(until) < 0) {
    $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.1));
  }
  // Takes down a prompt nobody answered, so a later touch cannot approve an old request.
  context.invalidate;
  return allowed === true;
}`;

// Each name is quoted, and cannot close its own quote to write a sentence into the prompt. Escaping the
// backslash too keeps two different names from reading the same.
const quoted = (value: string) =>
  `“${visible(value.replace(/[\\"“”]/g, (character) => `\\u{${character.charCodeAt(0).toString(16)}}`))}”`;

export async function confirmLocalApproval(
  { title, agentId, root }: { title: string; agentId: string; root: string },
  serviceAccount: string,
  additions: Variable[],
) {
  const count = additions.length === 1 ? "1 credential" : `${additions.length} credentials`;
  const fields = additions.map(({ name, ref }) => `${name} from ${quoted(ref)}`).join(", ");
  // macOS puts the program name and "is trying to" before this. What the title cannot change comes first.
  const reason = `load ${count} into conversation ${agentId.slice(0, 8)} of project ${quoted(basename(root))}, `
    + `through ${quoted(serviceAccount)}: ${fields}. Its title is ${quoted(title.slice(0, 40))}`;
  try {
    const { stdout } = await execCommand(
      "/usr/bin/osascript",
      ["-l", "JavaScript", "-e", script, reason, String(APPROVAL_SECONDS)],
      { timeout: (APPROVAL_SECONDS + 10) * 1000 },
    );
    return stdout.trim() === "true";
  } catch {
    return false;
  }
}
