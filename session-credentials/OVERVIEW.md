Map 1Password fields to environment variables and choose which ones each Paseo conversation loads.

Open **Credentials**, choose the variables you need, then select **Apply and reload**. Paseo names the conversation, the project and each 1Password field, and only **Allow** goes on. On macOS the computer running Paseo then asks for Touch ID, or your login password where Touch ID cannot be used. The prompt names the variables and the conversation, and no answer within two minutes counts as a refusal. Refuse a prompt you did not ask for. Someone has to be at the Mac, even when you apply from a phone. A Linux host has no such prompt: **Allow** in Paseo guards against loading by mistake, and a program on the host that calls the plugin directly can answer it.

After the reload, a line in the conversation names what this plugin loaded; it cannot see what another plugin changes afterwards. Clear a checkbox and apply again to remove a credential from the reloaded agent. New conversations and subagents start without grants. Grants reset when the plugin reloads.

## Setup

Use a macOS or Linux host with Paseo 0.21.1 or later, Git, the 1Password CLI, and a 1Password service account with vault read access. In **Settings → Plugins → Session Credentials**, add a connection (its token is saved in the macOS Keychain, or on Linux in an unencrypted file under `~/.config/session-credentials` that only your user can read; keep those permissions if you restore it from a backup), then add a project and choose its vault. A project's registered Git worktrees share its variables. Submodules and worktrees of a bare repository are not supported.

- **Add from 1Password** lists the vault's items and fields. Each variable starts with the field's name; change **Name in agent** if your tools expect another one.
- **Import .env** saves pasted values as one new item in the project's vault, then adds the variables. It uses your own 1Password account through the desktop app and may ask for your approval, so the service account can stay read-only.

Variable changes save automatically.

## Data access

Paseo stores mappings and the optional project prompt, which goes to the agent provider. The daemon passes the saved token to the 1Password CLI. **Add from 1Password** reads one item at a time and shows only its field names. Opening a project reads each mapped field to check access and shows only the result. **Import .env** sends the pasted values to the 1Password CLI on the host; the plugin does not store them. Removing a connection leaves its token saved on the host. Selected values enter the agent's environment, where the agent and its commands can read and use them. The agent is told which variables are loaded and which others the project has, so those names go to the agent provider.

The conversation approves what this plugin adds to the agent environment. The service account's vault permissions govern access in 1Password. Processes that run as the same user share that user's operating-system permissions.

Subagents that run inside the same agent process, such as those Claude Code starts, can use the credentials loaded in that conversation. A separate agent created through Paseo starts without them and needs its own selection and approval.

The approval controls what a conversation is given. It is not a barrier against an agent that goes looking: any program running as your user, including an agent's shell, can read the service account token from the Keychain or the token file. Touch ID stops a program from approving through this plugin; it does not protect the saved token. Give each service account read access to one low-risk vault.
