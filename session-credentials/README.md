# Session Credentials

Map 1Password fields to environment variables and choose which ones each Paseo conversation loads. Send the Netlify token to work. Let the rest of the vault take the afternoon off.

![Session Credentials in Paseo, with only the Netlify token selected and loaded](assets/hero.png)

Open **Settings → Plugins → Session Credentials** to set up a project. Use **Credentials** in a conversation to choose what to load. See [the plugin overview](OVERVIEW.md) for requirements and data access.

![Quick start. Map a field in Settings, select it in the conversation, then approve and check Loaded.](assets/quick-start.png)

## Try the preview

Run these commands on the Mac hosting your Paseo daemon. You'll need Paseo 0.21.1 or later, Git and the [1Password CLI](https://developer.1password.com/docs/cli/get-started/). In Paseo, enable plugins for that host under **Settings → Plugins**. Plugins run with the daemon user's permissions.

```sh
paseo plugin install git:iamcxa/kc-paseo-plugins:session-credentials --ref preview/session-credentials --id session-credentials-preview
paseo plugin ls session-credentials-preview
```

You can also paste this prompt into an agent on the same Paseo host:

> On my macOS Paseo host, check that Paseo is 0.21.1 or later and that Git and `op` are available. Install the Session Credentials preview with `paseo plugin install git:iamcxa/kc-paseo-plugins:session-credentials --ref preview/session-credentials --id session-credentials-preview`. Ask me before enabling plugins if the host switch is off. Run `paseo plugin ls session-credentials-preview` and confirm that it says `running`. Point me to **Settings → Plugins → Session Credentials** so I can enter my 1Password service account token and add mappings myself.

The preview ID gives Session Credentials its own Paseo settings. Test with a Git project where Project environment has no mappings so you can see exactly which credentials this preview loads.

## Develop locally

```sh
npm ci --ignore-scripts
npm run check
paseo plugin install "$PWD"
```

Run `npm run lint` for the fast Biome checks. `npm run check` also type-checks the plugin and verifies the packaged entries and listing images.

For an existing directory installation, use `paseo plugin reload paseo-project-env`.
