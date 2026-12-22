import { execCommand } from "@getpaseo/plugin/server";
import { basename } from "node:path";
import type { Variable } from "../shared/config";

const APPROVAL_SECONDS = 120;
// assets/icon.png at 128 px. A compiled plugin cannot find its own files.
// biome-ignore lint/security/noSecrets: This is the icon image.
const icon = "iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAMAAAD04JH5AAAAYFBMVEXF5asZMCMAAACy0pxQak7F5arY66j6/fpwi2cxSTaXtIbE5Kqu8qiFoniqqqp//39/f3///38+V0C/v3///wD/AP//qqq//38AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADEJRZOAAAAGHRSTlP+/wD//5kWAf///2UK/wMCAgL/BAEBAwRL+ekEAAADRklEQVR42u1b2W7jMAyURUnUGefq7v//6Up20/h2UVjkovA89CEIOiOK1MFohJzhavIfNEFrcRC0DgbzPzXXOZuYfoCxsB/GPVBRNETcE5BHX4O9R4gdwYaAS036PgwdyZqAKK9BVEYQmWZZwPMijSBAHMXgLQCvMggSBHnFuYBcIVoQQXd0YwGIhow/K4iIYwF4exDyZwV/bzgUkFcfUv4yC/E5EGCo+YsC8xYQqfJ/XAvxJeBGU/9TmEzcCfiIqDkEaCxbk2CagH4SLkVAi0YwwWCbBVyk5hKgM7loJVsAyr7UigdXBvRZ8BDyJhhxyzlgOAWYLEBzCtBSoGAFCsMrwIjAKyAIzStA8ws4ceLEiRMnKsIqZ4GPHlST4dgUpKZH4hx+gWXh965hFWCbN4Az/DkHPWv4m8bzhr9p7pzh76B4in+AxDl84qVwmH1K0S8Ew+yzAqizYFb8vkYSAID3AHvhh2FEjuOHvL1/jlAl2Cj+V8zVoSnoJxmu/Hr229fH7rD59/d5fX1JmBe/r7u8jke6VPxH175qVpDTbbT11Kl9uDercKPif9e+O1LAkN85pdyKFj/IBlcn/sp3cwveuqXZGHzZ18i/4REf7PKeB52y+4E5CGtnq1HyvRmLAlujAOeFBcsHX0iHLgKwUdhAsd/araRKBALU5pauqh88YbuqfPW7h99eVl55mGqngNqZIVs7BexPBR4lIO1MUXUBnltA2rkIqd+bA+xVkHaOeK52E4B9JfzeXqAIdsPEtRvCRq8LSPpg3zgR1b3/f9HMzoRUjcC0fCombICowTXodS9QpF2w0c1QTW5GFC0ocBt3Q2DrvtF2Ibf6AwwN6IUmDQHStEdE/1MMpHeXzDK04XsRvvQJGX+KO/Ercb6kYn/Mxv6cj/1BI/uTTv5HrZFZAPvD5pYzBOVpt/zDl4bFZFGe90fe5/35iX3gC0ARgFwhaC8fvckFuUwu+LL5GB6bj/l/jE7Z6oX0Vi8cmd1IzXaZ/3HFid1P0tr9njg1PLbMhscyC3SWT8RF120kmQa9ZnrtFNQPQpCrtt9i/EMZq0oIefm77Vm/60kIZs/63dnu85dCDfN7R79rfv+UUMn+j3P7/z9YxRsDp0inoAAAAABJRU5ErkJggg==";

// JavaScript for osascript. An alert can carry the plugin's name and icon, which a plain dialog cannot.
const script = `function run([payload]) {
  ObjC.import("Cocoa");
  const { icon, heading, rows, note, seconds } = JSON.parse(payload);

  const app = $.NSApplication.sharedApplication;
  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
  const alert = $.NSAlert.alloc.init;
  alert.messageText = heading;
  alert.informativeText = note;
  const image = $.NSImage.alloc.initWithData($.NSData.alloc.initWithBase64EncodedStringOptions(icon, 0));
  if (!image.isNil()) alert.icon = image;

  const runs = [];
  const add = (value, size, weight, color) => runs.push({ value, size, weight, color });
  rows.forEach(({ label, lines }, index) => {
    add(\`\${index ? "\\n\\n" : ""}\${label}\`, 11, 0, $.NSColor.secondaryLabelColor);
    lines.forEach(({ value, detail }, line) => {
      if (line) add("\\n", 5, 0, $.NSColor.labelColor);
      add(\`\\n\${value}\`, 13, 0.3, $.NSColor.labelColor);
      if (detail) add(\`\\n\${detail}\`, 11, 0, $.NSColor.secondaryLabelColor);
    });
  });
  const width = 300;
  const view = $.NSTextView.alloc.initWithFrame($.NSMakeRect(0, 0, width, 10));
  view.string = runs.map(({ value }) => value).join("");
  let start = 0;
  for (const { value, size, weight, color } of runs) {
    const range = $.NSMakeRange(start, value.length);
    view.setFontRange($.NSFont.systemFontOfSizeWeight(size, weight), range);
    view.setTextColorRange(color, range);
    start += value.length;
  }
  view.editable = false;
  view.selectable = false;
  view.drawsBackground = false;
  view.layoutManager.ensureLayoutForTextContainer(view.textContainer);
  const height = view.layoutManager.usedRectForTextContainer(view.textContainer).size.height;
  view.setFrame($.NSMakeRect(0, 0, width, height));
  const scroll = $.NSScrollView.alloc.initWithFrame($.NSMakeRect(0, 0, width, Math.min(height, 320)));
  scroll.documentView = view;
  scroll.hasVerticalScroller = height > 320;
  scroll.drawsBackground = false;
  alert.accessoryView = scroll;

  const allow = alert.addButtonWithTitle("Allow");
  const deny = alert.addButtonWithTitle("Don’t Allow");
  // Escape refuses, and no key approves by accident.
  allow.keyEquivalent = "";
  deny.keyEquivalent = "\\u001b";
  alert.layout;
  alert.window.level = $.NSFloatingWindowLevel;
  alert.window.initialFirstResponder = deny;
  app.activateIgnoringOtherApps(true);
  app.performSelectorWithObjectAfterDelayInModes("abortModal", null, seconds, $(["NSModalPanelRunLoopMode"]));
  return alert.runModal === $.NSAlertFirstButtonReturn || false;
}`;

/** Shows control and bidirectional characters as codes, so a name cannot rearrange the window's text. */
function visible(value: string) {
  return value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,
    (character) => `\\u{${(character.codePointAt(0) ?? 0).toString(16)}}`);
}

export async function confirmLocalApproval(
  { title, agentId, root }: { title: string; agentId: string; root: string },
  serviceAccount: string,
  additions: Variable[],
) {
  const count = additions.length === 1 ? "a credential" : `${additions.length} credentials`;
  const payload = {
    icon,
    seconds: APPROVAL_SECONDS,
    heading: `“Session Credentials” wants to load ${count} into a Paseo conversation`,
    note: "The agent restarts. It and the commands it runs can then use the values.",
    rows: [
      { label: "Conversation", lines: [{ value: visible(title), detail: `ID ${agentId.slice(0, 8)}` }] },
      { label: "Project", lines: [{ value: visible(basename(root)), detail: visible(root) }] },
      {
        label: `From 1Password, through ${visible(serviceAccount)}`,
        lines: additions.map(({ name, ref }) => ({ value: name, detail: visible(ref) })),
      },
    ],
  };
  try {
    const { stdout } = await execCommand("/usr/bin/osascript", ["-l", "JavaScript", "-e", script, JSON.stringify(payload)], {
      timeout: (APPROVAL_SECONDS + 10) * 1000,
    });
    return stdout.trim() === "true";
  } catch {
    return false;
  }
}
