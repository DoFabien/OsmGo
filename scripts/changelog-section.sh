#!/usr/bin/env bash
# Prints the CHANGELOG.md section of a version (the lines under "# X.Y.Z" up to
# the next "# " heading), without surrounding blank lines. Fails when the
# section is missing or empty.

set -euo pipefail

if [[ "$#" -ne 1 ]]; then
    echo "Usage: $0 X.Y.Z" >&2
    exit 1
fi

readonly VERSION="$1"
readonly CHANGELOG="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/CHANGELOG.md"

section="$(
    awk -v version="${VERSION}" '
        /^# / {
            if (found) exit
            heading = $0
            sub(/^# +/, "", heading)
            sub(/[[:space:]]+$/, "", heading)
            found = (heading == version)
            next
        }
        found { print }
    ' "${CHANGELOG}" | sed -e '/./,$!d'
)"

if [[ -z "${section//[[:space:]]/}" ]]; then
    echo "CHANGELOG.md has no section for ${VERSION}." >&2
    exit 1
fi

printf '%s\n' "${section}"
