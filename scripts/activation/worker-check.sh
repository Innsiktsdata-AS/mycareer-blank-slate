#!/bin/sh
set -eu
test "$(cat "$HOME/.config/karrierenmin/role")" = Worker
cd "$(dirname "$0")/../.."
exec /usr/bin/env -i USER="$(id -un)" LOGNAME="$(id -un)" LANG=en_US.UTF-8 \
  HOME="$HOME" KM_ROLE=Worker \
  PATH="$HOME/.local/share/karrierenmin/node24/node_modules/.bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin" \
  /bin/sh -ec '
    node -e "if (process.versions.node.split(\".\")[0] !== \"24\") process.exit(1)"
    node scripts/activation/km02a-check.mjs
    npm test
    npm run test:package:unit
    npm run typecheck
  '
