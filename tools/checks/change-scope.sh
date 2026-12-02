#!/usr/bin/env bash
# Decides whether a push or pull request can only have touched markdown, so the heavy
# checks can be skipped while the job itself still runs and reports success (a job that
# never runs leaves its required check "Expected" and blocks the merge).
#
# CI-only: needs the event's base commit (full SHA) in $BASE_SHA and a checkout to diff
# against. Fails open: no base, an unfetchable base, an empty diff or any non-markdown
# file all mean the heavy checks run. Only markdown is treated as inert;
# apps/activation-core/README.md is asserted by
# apps/activation-core/tests/server-credentials.test.mjs and is therefore *not* exempt.
set -uo pipefail

base="${BASE_SHA:-}"
full=true
known=false
changed=""
if [ -n "$base" ] && git fetch --no-tags --quiet --depth=1 origin "$base" 2>/dev/null; then
  if diffed=$(git diff --name-only "$base" HEAD 2>/dev/null); then
    known=true
    changed="$diffed"
    if [ -n "$changed" ] && ! printf '%s\n' "$changed" | grep -qv '\.md$'; then
      full=false
    fi
  fi
fi

if [ "$known" = true ]; then
  echo "changed files: ${changed:-<none>}"
else
  echo "changed files: <base unavailable, running everything>"
fi
echo "full=$full"
if [ -n "${GITHUB_OUTPUT:-}" ]; then
  echo "full=$full" >> "$GITHUB_OUTPUT"
fi
