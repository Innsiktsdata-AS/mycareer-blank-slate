#!/bin/sh
set -eu
test "$(cat "$HOME/.config/karrierenmin/role")" = Worker
cd "$(dirname "$0")/../.."
# Keep user-level npm, cloud and GitHub credential stores outside test configuration.
test_home=$(mktemp -d /tmp/km-worker.XXXXXXXX)
trap 'rm -rf "$test_home"' EXIT
/usr/bin/env -i USER="$(id -un)" LOGNAME="$(id -un)" LANG=en_US.UTF-8 \
  HOME="$test_home" GIT_TERMINAL_PROMPT=0 KM_ROLE=Worker \
  PATH="$HOME/.local/share/karrierenmin/node24/node_modules/.bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin" \
  /bin/sh -ec '
    node -e "if (process.versions.node.split(\".\")[0] !== \"24\") process.exit(1)"
    node scripts/activation/machine-check.mjs
    node scripts/activation/cutover-check.mjs
    node scripts/activation/executor-check.mjs
    node scripts/activation/km02a-check.mjs
    npm test
    npm run test:package:unit
    npm run typecheck
  '
