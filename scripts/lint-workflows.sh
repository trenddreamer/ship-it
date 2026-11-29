#!/usr/bin/env bash
# `npm run lint:workflows`: actionlint reads the workflows, passing each
# `run:` block to shellcheck, and shellcheck reads scripts/*.sh. CI runs this
# after `npm run check`, so run it after changing either.
#
# Needs actionlint and shellcheck on the PATH, at the versions ci.yml pins
# (the official releases, checked against their published sha256). CI sets
# ACTIONLINT to the binary it downloaded.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

actionlint="${ACTIONLINT:-actionlint}"
for tool in "$actionlint" shellcheck; do
  if ! command -v "$tool" >/dev/null; then
    echo "lint:workflows: $tool isn't installed. Install the version .github/workflows/ci.yml pins." >&2
    exit 1
  fi
done

# Both run, so one run reports every problem.
failed=0
"$actionlint" || failed=1
shellcheck scripts/*.sh || failed=1
exit "$failed"
