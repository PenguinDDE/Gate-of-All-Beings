#!/usr/bin/env bash
# Maps changed paths to the check groups they can affect, so a push or pull request
# installs, builds and tests only those. `regression` / `merge-gate` still run and
# report on every event (a job skipped by workflow `paths` filtering leaves its
# required check "Expected" and blocks the merge); only the steps inside the job are
# selected here.
#
# CI-only: needs the event's base commit (full SHA) in $BASE_SHA and a checkout to
# diff against. For local tests, set CHANGE_SCOPE_FILES to a newline-separated path
# list to skip the diff. Fails open: an unknown path, an unavailable base, an empty
# diff, or any change to shared/build infrastructure (packages/, services/, tools/,
# root config, workflows) selects everything.
#
# Groups and the groups they can reach:
#   docs             only .md files (audits only)
#   www              apps/www/** (homepage build, gallery engine tests)
#   cards            apps/cards/**
#   huiguan          apps/huiguan/**
#   management       apps/management/**
#   ecology          apps/ecology/**
#   softie           apps/softie/**
#   world-map        apps/world-map/**
#   shell            apps/shell/** (all modules, portal routing, lifecycle)
#   activation-core  apps/activation-core/** (pnpm project)
#   lab              apps/huiguan-lab/** (separate `lab` job)
#   tools            tools/**, services/**, packages/**, root config (full)
# apps/activation-core/README.md is asserted by server-credentials.test.mjs and is
# therefore not treated as documentation.
set -uo pipefail

base="${BASE_SHA:-}"
changed=""
known=false
if [ -n "${CHANGE_SCOPE_FILES+set}" ]; then
  changed="${CHANGE_SCOPE_FILES-}"
  known=true
elif [ -n "$base" ] && git fetch --no-tags --quiet --depth=1 origin "$base" 2>/dev/null; then
  if diffed=$(git diff --name-only "$base" HEAD 2>/dev/null); then
    known=true
    changed="$diffed"
  fi
fi

full=false
groups=" "
reason="all changed paths map to a known scope"
add_group() { case "$groups" in *" $1 "*) ;; *) groups="$groups$1 " ;; esac; }
has_group() { case "$groups" in *" $1 "*) return 0 ;; esac; return 1; }

if [ "$known" = true ] && [ -n "$changed" ]; then
  while IFS= read -r path; do
    [ -z "$path" ] && continue
    case "$path" in
      apps/activation-core/README.md) add_group activation-core ;;
      *.md) add_group docs ;;
      apps/www/*) add_group www ;;
      apps/cards/*) add_group cards ;;
      apps/huiguan-lab/*) add_group lab ;;
      apps/huiguan/*) add_group huiguan ;;
      apps/management/*) add_group management ;;
      apps/ecology/*) add_group ecology ;;
      apps/softie/*) add_group softie ;;
      apps/world-map/*) add_group world-map ;;
      apps/shell/*) add_group shell ;;
      apps/activation-core/*) add_group activation-core ;;
      *)
        full=true
        reason="unknown path selects everything (fail open): $path"
        break
        ;;
    esac
  done <<< "$changed"
elif [ "$known" = true ]; then
  full=true
  reason="empty diff selects everything (fail open)"
else
  full=true
  reason="base unavailable selects everything (fail open)"
fi

root_npm=false
pnpm=false
playwright=false
pillow=false
ffmpeg=false
gallery_engine=false
npm_modules=""
build_modules=""
build_homepage=false
build_site=false
portal=false
shell_tests=false
huiguan_register=false
domain_scan=false
module_lifecycle=false
lifecycle_modules=""
cards_navigation=false
real_navigation=false
lab=false
verify=""
regression_groups=""

append_module() { case " $npm_modules " in *" $1 "*) ;; *) npm_modules="${npm_modules:+$npm_modules }$1" ;; esac; }
append_build() { case " $build_modules " in *" $1 "*) ;; *) build_modules="${build_modules:+$build_modules }$1" ;; esac; }
append_regression() { case " $regression_groups " in *" $1 "*) ;; *) regression_groups="${regression_groups:+$regression_groups,}$1" ;; esac; }

if [ "$full" = true ]; then
  groups=" all "
  root_npm=true
  pnpm=true
  playwright=true
  pillow=true
  ffmpeg=true
  npm_modules="cards management ecology softie"
  build_modules="all"
  build_homepage=true
  build_site=true
  portal=true
  shell_tests=true
  huiguan_register=true
  domain_scan=true
  module_lifecycle=true
  cards_navigation=true
  real_navigation=true
  lab=true
  verify="modules,homepage,site"
  regression_groups="all"
elif [ "$groups" = " docs " ]; then
  reason="documentation only: dependency audits only"
else
  # Every code change also means the release/tooling contracts and the Python
  # syntax scan are cheap enough to keep.
  append_regression tools
  if has_group cards; then
    root_npm=true
    playwright=true
    append_module cards
    append_build cards
    append_regression cards
  fi
  if has_group huiguan; then
    root_npm=true
    playwright=true
    pillow=true
    huiguan_register=true
    append_regression huiguan
  fi
  if has_group management; then
    append_module management
    append_build management
    append_regression management
  fi
  if has_group ecology; then
    append_module ecology
    append_build ecology
    append_regression ecology
  fi
  if has_group softie; then
    append_module softie
    append_build softie
    append_regression softie
  fi
  if has_group world-map; then
    # world-map is a root workspace, so the root install is what builds it.
    root_npm=true
    append_build world-map
    append_regression world-map
  fi
  if has_group activation-core; then
    pnpm=true
    append_regression activation-core
  fi
  if has_group www; then
    gallery_engine=true
    ffmpeg=true
    build_homepage=true
    append_regression www
  fi
  if has_group shell; then
    # Shell changes can reach any module mount, so build the whole candidate set.
    root_npm=true
    playwright=true
    shell_tests=true
    portal=true
    build_modules="all"
    npm_modules="cards management ecology softie"
    append_regression shell
  fi
  has_group lab && lab=true
  # The two real-build browser checks each drive several modules through the
  # built Shell, so their inputs are built even when only one of them changed.
  if has_group cards; then
    cards_navigation=true
    append_build slay
    append_build management
    append_module management
  fi
  if has_group management || has_group ecology || has_group softie || has_group world-map; then
    real_navigation=true
    root_npm=true
    playwright=true
    for module in management softie ecology aeon world-map; do
      append_build "$module"
    done
    append_module management
    append_module softie
    append_module ecology
  fi
  if [ -n "$build_modules" ]; then
    domain_scan=true
    verify="modules"
    if [ "$build_modules" = "all" ]; then
      module_lifecycle=true
    else
      # The real mount harness only knows these three modules (it switches their
      # embedded views); ecology and world-map are built and tested without it.
      lifecycle=""
      for module in cards management softie; do
        has_group "$module" && lifecycle="${lifecycle:+$lifecycle,}$module"
      done
      if [ -n "$lifecycle" ]; then
        module_lifecycle=true
        lifecycle_modules="$lifecycle"
        # The harness always anchors on Softie, so a partial candidate needs it
        # built and installed even when it did not change.
        if ! printf ' %s ' "$build_modules" | grep -q ' softie '; then
          append_build softie
          append_module softie
        fi
      fi
    fi
  fi
  if [ "$build_homepage" = true ]; then
    domain_scan=true
    verify="${verify:+$verify,}homepage"
  fi
  if [ "$build_site" = true ]; then
    verify="${verify:+$verify,}site"
  fi
fi

groups_out="all"
if [ "$full" != true ]; then
  groups_out="$(echo $groups)"
fi

echo "changed files: ${changed:-<none>}"
if [ "$full" = true ]; then
  echo "selected groups: all"
  echo "skipped groups: none"
else
  echo "selected groups: ${groups_out:-none}"
  skipped=""
  for group in www cards huiguan huiguan-lab management ecology softie world-map shell activation-core docs; do
    has_group "$group" || skipped="${skipped:+$skipped,}$group"
  done
  echo "skipped groups: ${skipped:-none}"
fi
echo "reason: $reason"
echo "installs: root_npm=$root_npm pnpm=$pnpm playwright=$playwright pillow=$pillow ffmpeg=$ffmpeg gallery_engine=$gallery_engine"
echo "builds: modules=[$build_modules] homepage=$build_homepage site=$build_site verify=[$verify]"
echo "checks: regression_groups=[$regression_groups] portal=$portal shell=$shell_tests huiguan_register=$huiguan_register cards_navigation=$cards_navigation real_navigation=$real_navigation lab=$lab"

emit() {
  printf '%s=%s\n' "$1" "$2"
  if [ -n "${GITHUB_OUTPUT:-}" ]; then
    printf '%s=%s\n' "$1" "$2" >> "$GITHUB_OUTPUT"
  fi
}

emit full "$full"
emit groups "$groups_out"
emit root_npm "$root_npm"
emit pnpm "$pnpm"
emit playwright "$playwright"
emit pillow "$pillow"
emit ffmpeg "$ffmpeg"
emit gallery_engine "$gallery_engine"
emit npm_modules "$npm_modules"
emit build_modules "$build_modules"
emit build_homepage "$build_homepage"
emit build_site "$build_site"
emit portal "$portal"
emit shell_tests "$shell_tests"
emit huiguan_register "$huiguan_register"
emit domain_scan "$domain_scan"
emit module_lifecycle "$module_lifecycle"
emit lifecycle_modules "$lifecycle_modules"
emit cards_navigation "$cards_navigation"
emit real_navigation "$real_navigation"
emit verify "$verify"
emit regression_groups "$regression_groups"
emit lab "$lab"
emit reason "$reason"
