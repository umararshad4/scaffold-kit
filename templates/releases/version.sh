#!/usr/bin/env bash
# Run on the release PR branch, from the repository root.
set -euo pipefail
locks=()
for file in package-lock.json npm-shrinkwrap.json pnpm-lock.yaml yarn.lock bun.lock bun.lockb; do
  if [[ -f "$file" ]]; then locks+=("$file"); fi
done
if [[ ${#locks[@]} != 1 ]]; then
  echo 'Commit exactly one JavaScript lockfile before running Changesets.' >&2
  exit 1
fi
npm exec --yes --package=@changesets/cli@3.1.0 -- changeset version
case ${locks[0]} in
  package-lock.json|npm-shrinkwrap.json)
    launcher=(npm)
    if [[ "$(node -p 'require("./package.json").packageManager || ""')" == npm@* ]]; then launcher=(corepack npm); fi
    "${launcher[@]}" install --package-lock-only --ignore-scripts --no-audit --no-fund
    ;;
  pnpm-lock.yaml) corepack pnpm install --lockfile-only --no-frozen-lockfile --ignore-scripts ;;
  yarn.lock)
    if [[ "$(corepack yarn --version)" == 1.* ]]; then corepack yarn install --ignore-scripts
    else YARN_ENABLE_IMMUTABLE_INSTALLS=false corepack yarn install --mode=update-lockfile; fi
    ;;
  bun.lock|bun.lockb) bun install --lockfile-only --ignore-scripts ;;
esac
