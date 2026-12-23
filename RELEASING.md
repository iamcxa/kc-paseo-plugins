# Releasing Session Credentials

1. Title pull requests as conventional commits scoped to the folder, such as `fix(session-credentials): …`. The title becomes the squash commit, and Release Please builds the version and changelog from it. Never edit those by hand.
2. Release Please keeps one release pull request open. Before merging it, check that the `ci` workflow passed on its branch and that the listing text and screenshots match the plugin.
3. Merging it is the release. It creates the tag `session-credentials-vX.Y.Z` and the GitHub release.
4. The `publish-session-credentials` job in `release-please.yml` checks out that tag, checks the version and runs the plugin checks before publishing to npm using trusted publishing with automatic provenance. The Paseo registry can then pick up the new npm version automatically.

For the switch to npm, after merging the packaging change and before merging the next release pull request, the maintainer must publish `paseo-session-credentials@0.1.0` once from `session-credentials/` in a clean checkout of `main` with no untracked files and register `iamcxa/kc-paseo-plugins` with workflow filename `release-please.yml` as the package's trusted publisher on npm, allowing direct `npm publish`. Complete the first automated publish within two days of registration to validate the trusted publisher before it expires. See [npm trusted publishing](https://docs.npmjs.com/trusted-publishers). Resubmit the Paseo registry listing once using `npm:paseo-session-credentials`.

If publishing fails, open the original `release-please` workflow run in GitHub Actions and re-run only the publish job, preserving the original release tag and commit outputs. If a release is tagged but the publish job never runs (for example, the run is cancelled before the release outputs are available), the maintainer must verify the release commit and package version, run the checks and publish by hand from a clean checkout of that tag.

If a release is bad, revert the change on `main` and release the revert as a new version. Never move a tag: the registry pins its commit.

Run the checks locally with `npm run check` in `session-credentials/`. After committing, run `node .github/scripts/install-plugin.mjs session-credentials` from the root. It packs the committed plugin and installs the unpacked tarball into a throwaway Paseo host. Repeat with `latest` as the second argument to check the latest Paseo version. Neither run touches `~/.paseo`.
