import { execCommand } from "@getpaseo/plugin/server";
import type { Variable } from "../shared/config";

const script = `use scripting additions
  on run argv
    set answer to display dialog (item 1 of argv) buttons {"Cancel", "Allow"} default button 1 cancel button 1 with title "Paseo credential approval" giving up after 45
    if (gave up of answer) then return "Cancel"
    return (button returned of answer)
  end run`;

function approvalText(value: string) {
  return JSON.stringify(value).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,
    (character) => `\\u{${(character.codePointAt(0) ?? 0).toString(16)}}`);
}

export async function confirmLocalApproval(
  { title, agentId, root }: { title: string; agentId: string; root: string },
  serviceAccount: string,
  additions: Variable[],
) {
  const message = [
    "Allow this conversation to use these credentials after reload?",
    `Conversation: ${approvalText(title)} (${agentId.slice(0, 8)})\nProject: ${approvalText(root)}\n1Password connection: ${approvalText(serviceAccount)}`,
    ...additions.map(({ name, ref }) => `${name}\n${approvalText(ref)}`),
  ].join("\n\n");
  try {
    const { stdout } = await execCommand("/usr/bin/osascript", ["-e", script, message], { timeout: 50_000 });
    return stdout.trim() === "Allow";
  } catch {
    return false;
  }
}
