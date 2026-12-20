release_age=259200

bun_packages() {
  printf '%s\n' . tests/plugin/homebridge tests/plugin/vet/*
}

install_seed() {
  local seed=$1 target=$2

  mkdir -p "$target"
  cp "$seed"/{bun.lock,package.json} "$target"
  bun --no-orphans install --cwd "$target" --frozen-lockfile
}

lifted_packages() {
  bun_packages | grep --fixed-strings --invert-match --line-regexp tests/plugin/vet/floor
}

ignored_ids() {
  awk 'NF { print $1 }' <<<"${AUDIT_IGNORE:-}"
}

patched_releases() {
  gh api \
    --jq '
      [
        .vulnerabilities[]
        | select(.first_patched_version)
        | "`\(.package.name)` \(.first_patched_version)"
      ]
      | join(", ")
    ' \
    "advisories/$1"
}
