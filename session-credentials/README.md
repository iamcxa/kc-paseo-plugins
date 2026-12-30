# Session Credentials

Map 1Password fields to environment variables and choose which ones each Paseo conversation loads. Send the Netlify token to work. Let the rest of the vault take the afternoon off.

![Session Credentials in Paseo, with only the Netlify token selected and loaded](assets/hero.png)

Open **Settings → Plugins → Session Credentials** to set up a project. Use **Credentials** in a conversation to choose what to load. See [the plugin overview](OVERVIEW.md) for requirements and data access.

![Quick start. Add fields from 1Password in Settings, select what the conversation needs, then allow it in Paseo and, on a Mac, confirm with Touch ID.](assets/quick-start.png)

## Install

Run these commands on the macOS or Linux computer hosting your Paseo daemon. You'll need Paseo 0.21.1 or later, Git (for project and worktree detection) and the [1Password CLI](https://developer.1password.com/docs/cli/get-started/). In Paseo, enable plugins for that host under **Settings → Plugins**. Plugins run with the daemon user's permissions.

```sh
paseo plugin install npm:paseo-session-credentials
paseo plugin ls session-credentials
```

You can also paste this prompt into an agent on the same Paseo host:

> On my Paseo host (macOS or Linux), check that Paseo is 0.21.1 or later and that Git and `op` are available. If Session Credentials is already installed from Git, follow https://github.com/iamcxa/kc-paseo-plugins/tree/main/session-credentials#move-from-a-git-installation with me and do not remove the plugin until its saved settings are backed up. Otherwise install it with `paseo plugin install npm:paseo-session-credentials`. Ask me before enabling plugins if the host switch is off. Run `paseo plugin ls session-credentials` and confirm that it says `running`. Point me to **Settings → Plugins → Session Credentials** so I can enter my 1Password service account token and add mappings myself.

## Move from a Git installation

Paseo allows only one installation with the `session-credentials` plugin ID. Removing the Git installation deletes its saved plugin settings. On the Mac hosting Paseo, back up `projects.json` before removing the plugin, then restore it and reload the npm installation. With npm available and the default Paseo home, run:

```sh
settings="$HOME/.paseo/plugin-settings/session-credentials"
test -f "$settings/projects.json" &&
npm view paseo-session-credentials version &&
backup=$(mktemp -d "$HOME/session-credentials-backup.XXXXXX") &&
cp -p "$settings/projects.json" "$backup/projects.json" &&
printf 'Settings backup: %s\n' "$backup" &&
paseo plugin remove session-credentials &&
paseo plugin install npm:paseo-session-credentials &&
mkdir -p "$settings" &&
cp -p "$backup/projects.json" "$settings/projects.json" &&
paseo plugin reload session-credentials &&
paseo plugin ls session-credentials
```

The backup stays at the printed path. If migration stops after removal, do not rerun the block. Fix the installation error and retry `paseo plugin install npm:paseo-session-credentials` if the plugin is missing, then replace the path below with the printed backup directory and restore the settings:

```sh
backup="/path/to/printed-backup"
settings="$HOME/.paseo/plugin-settings/session-credentials"
mkdir -p "$settings" &&
cp -p "$backup/projects.json" "$settings/projects.json" &&
paseo plugin reload session-credentials &&
paseo plugin ls session-credentials
```

Only if you never saved mappings and the Git installation is still configured, check `npm view paseo-session-credentials version`, remove the Git installation and run the npm install command above.

## Move from Project environment

Session Credentials has its own plugin ID, so mappings saved under `paseo-project-env` do not carry over by themselves. To copy them, run this before you install Session Credentials. It skips variables with no 1Password field and stops if Session Credentials already has settings.

```sh
cd ~/.paseo/plugin-settings &&
mkdir session-credentials &&
jq '.values.projects[].variables |= map(select(.ref != ""))' paseo-project-env/projects.json > session-credentials/projects.json &&
chmod 600 session-credentials/projects.json &&
paseo plugin disable paseo-project-env
```

Your 1Password token stays in the macOS Keychain and keeps working. Keep the old plugin disabled: it loads every mapped variable into each new agent. Conversations need their credentials selected and approved again.

## Develop locally

```sh
npm ci --ignore-scripts
npm run check
paseo plugin install "$PWD"
```

Run `npm run lint` for the fast Biome checks. `npm run check` also type-checks the plugin and verifies the packaged entries and listing images.

For an existing directory installation, use `paseo plugin reload session-credentials`.
