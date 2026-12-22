# Releasing Session Credentials

1. Title pull requests as conventional commits scoped to the folder, such as `fix(session-credentials): …`. The title becomes the squash commit, and Release Please builds the version and changelog from it. Never edit those by hand.
2. Release Please keeps one release pull request open. Before merging it, check that the `ci` workflow passed on its branch and that the listing text and screenshots match the plugin.
3. Merging it is the release. It creates the tag `session-credentials-vX.Y.Z` and the GitHub release.
4. Follow the reminder issue that the release opens. The Paseo registry never updates a Git plugin by itself, so every version is submitted again, pinned to its tag.

If a release is bad, revert the change on `main` and release the revert as a new version. Never move a tag: the registry pins its commit.

Run the checks locally with `npm run check` in `session-credentials/`. After committing, run `node .github/scripts/install-plugin.mjs session-credentials` from the root. It installs the commit into a throwaway Paseo host and never touches `~/.paseo`.
