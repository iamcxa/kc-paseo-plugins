# Releasing Session Credentials

1. Title pull requests as conventional commits scoped to the folder, such as `fix(session-credentials): …`. The title becomes the squash commit, and Release Please builds the version and changelog from it. Never edit those by hand.
2. Release Please keeps one release pull request open. Before merging it, check that the `ci` workflow passed on its branch and that the listing text and screenshots match the plugin.
3. Merging it is the release. It creates the tag `session-credentials-vX.Y.Z` and the GitHub release.
4. The `check-session-credentials` job in `release-please.yml` verifies the released tag, commit and version and runs the plugin checks. The `publish-session-credentials` job verifies them again and publishes to npm using trusted publishing with automatic provenance. The market listing must be resubmitted with the source `npm:paseo-session-credentials` before the Paseo registry can pick up new npm versions automatically.

Before merging the first release pull request, register the npm trusted publisher for `iamcxa/kc-paseo-plugins` and workflow filename `release-please.yml`. Allow direct `npm publish` and complete the first automated publish within two days of registration. Renaming the workflow file breaks trusted publishing. See [npm trusted publishing](https://docs.npmjs.com/trusted-publishers).

If publishing fails, open the original `release-please` workflow run in GitHub Actions and re-run only the publish job, preserving the original release tag and commit outputs. If the checks failed, re-run the check job and its dependent publish job. If the `release-please` job itself failed after creating the release, publish by hand using the instructions below. Re-running failed jobs finds no new release and skips both later jobs.

If a release is tagged but the workflow cannot publish it, open the [GitHub release](https://github.com/iamcxa/kc-paseo-plugins/releases), copy the release tag, and click its short commit SHA to copy the full 40-character SHA. Substitute them below. Before a second attempt, delete the `session-credentials-release` and `session-credentials-publish` folders created by the first attempt. A hand publish has no provenance.

```sh
export TAG=session-credentials-vX.Y.Z RELEASE_SHA=RELEASE_COMMIT_SHA
git clone https://github.com/iamcxa/kc-paseo-plugins.git session-credentials-release &&
cd session-credentials-release &&
git checkout --detach "refs/tags/$TAG" &&
(cd session-credentials && bash ../.github/scripts/verify-session-credentials-release.sh && npm ci --ignore-scripts && npm run check) &&
git worktree add --detach ../session-credentials-publish "$RELEASE_SHA" &&
cd ../session-credentials-publish/session-credentials &&
bash ../.github/scripts/verify-session-credentials-release.sh &&
npm login &&
npm publish --ignore-scripts
```

If a release is bad, revert the change on `main` and release the revert as a new version. Never move a tag because it identifies the released commit used to build the published npm artifact.

Run the checks locally with `npm run check` in `session-credentials/`. After committing, run `node .github/scripts/install-plugin.mjs session-credentials` from the root. It packs the committed plugin and installs the unpacked tarball into a throwaway Paseo host. Repeat with `latest` as the second argument to check the latest Paseo version. Neither run touches `~/.paseo`.
