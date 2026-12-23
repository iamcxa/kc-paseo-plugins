#!/usr/bin/env bash
set -euo pipefail

if [[ ! "$TAG" =~ ^session-credentials-v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "Missing or invalid Session Credentials release tag." >&2
  exit 1
fi

test "$(git rev-parse --verify "refs/tags/$TAG^{commit}")" = "$RELEASE_SHA"
test "$(git rev-parse HEAD)" = "$RELEASE_SHA"
version=$(node -p 'require("./package.json").version')
test "$TAG" = "session-credentials-v$version"
