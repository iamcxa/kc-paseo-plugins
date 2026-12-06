Spacedock Review inline opens a Spacedock Review document inside Paseo, in a Review tab beside the chat, so you can read it and comment on it without leaving Paseo. Mermaid diagrams, tables and code render with Paseo's own Markdown, on desktop, web and phones.

## Opening a review

- When an agent's message contains a share link (`https://review.spacedock.md/r/...`), an **Open review** card appears under the message. Press it to open the document beside the chat.
- Type `/review <share link>` in the composer to open one directly.
- Type `/review <file.md> [question]` to publish a Markdown file with `rr` and open it. A relative path is resolved from the workspace folder.
- The Review tab also takes a pasted share link.

## What it can do

- **Read**: the document, its question, version and the owner's decision state.
- **Comment**: press the speech bubble beside a passage, adjust the quote, write the comment and send it. Comments are sent as a guest reviewer under the name in "Comment as" (the Room's anonymous name until you change it). The name is self-declared and not verified.
- **See comments**: your own comments always. Every reviewer's comments and the owner's decision when this computer's `rr` device published the document.
- **Decide**: not inline. Spacedock Review accepts a decision only from a browser signed in to the owner's account, so **Decide in browser** opens the share link. The tab shows the decision once it is made.

## How it works

The daemon side of the plugin talks to the Review service over HTTPS. It enters the Room the way a browser does and keeps the Room session in `~/.local/state/paseo-spacedock-review/sessions.json` (mode 600), so reopening a review resumes the same reviewer instead of starting a new one. To list every comment it reads the `rr` device credential in `~/.local/state/subspace/relay/`. Credentials never leave the daemon and are never logged.

## Setup and limits

- Publishing and the full comment list need `rr` (subspace-relay-client) on the daemon host. Reading and commenting need only the share link.
- Requires Paseo 0.19.1 or later. Paseo 0.19 shows one Review tab per workspace; opening another link retargets it.
- Comments on a diagram or code block quote the heading above it.
- Document text, comments and names come from the Review service and are shown as data.
