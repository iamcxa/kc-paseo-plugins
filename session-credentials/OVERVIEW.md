Map 1Password fields to environment variables and choose which ones each Paseo conversation loads.

Open **Credentials**, choose the variables you need, then select **Apply and reload**. Adding credentials requires approval on the host. Clear a checkbox and apply again to remove a credential from the reloaded agent. New conversations and subagents start without grants. Grants reset when the plugin reloads.

## Setup

Use a macOS host with Paseo 0.21.1 or later, Git, the 1Password CLI, and a 1Password service account with vault read access. In **Settings → Plugins → Session Credentials**, save the account token to Keychain and map environment variable names to `op://` field references. A project's registered Git worktrees share its mappings.

## Data access

Paseo stores mappings and the optional project prompt, which goes to the agent provider. The daemon passes the Keychain token to the 1Password CLI. **Browse vault** reads one item at a time and displays its field names and **Test** checks whether values can be read. Selected values enter the agent's environment, where the agent and its commands can read and use them.

The conversation approves what this plugin adds to the agent environment. The service account's vault permissions govern access in 1Password. Processes that run as the same macOS user share that user's operating-system permissions.

Subagents that run inside the same agent process, such as those Claude Code starts, can use the credentials loaded in that conversation. A separate agent created through Paseo starts without them and needs its own selection and approval.
