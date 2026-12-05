#!/usr/bin/env bash

# One command for the signed Android release: loads the signing variables from
# the ignored .env.android-signing file, sets VERSION_CODE to the current Unix
# time, then runs the reference Docker build, which tests, signs and verifies
# the APK and the AAB written to dist/android/.

set -euo pipefail

readonly REPOSITORY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
readonly SIGNING_ENV_FILE="${REPOSITORY_DIR}/.env.android-signing"
readonly VERSION_FILE="${REPOSITORY_DIR}/android/version.properties"
readonly OUTPUT_DIR="${REPOSITORY_DIR}/dist/android"

usage() {
    cat >&2 <<EOF
Usage: $0 [--keep-version-code] [--no-cache]

  --keep-version-code  rebuild with the VERSION_CODE already in
                       android/version.properties instead of raising it
  --no-cache           rebuild the Docker image from scratch
EOF
    exit 1
}

bump_version_code=true
docker_options=()
for argument in "$@"; do
    case "${argument}" in
        --keep-version-code) bump_version_code=false ;;
        --no-cache) docker_options+=(--no-cache) ;;
        *) usage ;;
    esac
done

if [[ ! -f "${SIGNING_ENV_FILE}" || ! -r "${SIGNING_ENV_FILE}" ]]; then
    echo "Missing ${SIGNING_ENV_FILE}: see \"Signed reference build in Docker\" in CONTRIBUTING.md." >&2
    exit 1
fi

set -a
# shellcheck disable=SC1090
. "${SIGNING_ENV_FILE}"
set +a

cd "${REPOSITORY_DIR}"

if [[ "${bump_version_code}" == true ]]; then
    node scripts/android-version-code.mjs
fi

# Artifacts of a previous version must not sit next to the new ones.
rm -f "${OUTPUT_DIR}"/osmgo-*.apk "${OUTPUT_DIR}"/osmgo-*.aab \
    "${OUTPUT_DIR}/SHA256SUMS" "${OUTPUT_DIR}/build-info.json"

"${REPOSITORY_DIR}/scripts/build-android-docker.sh" "${docker_options[@]}"

echo
echo "Signed Android release ($(sed -n 's/^VERSION_CODE=/versionCode /p' "${VERSION_FILE}")):"
ls -1 "${OUTPUT_DIR}"/osmgo-*.apk "${OUTPUT_DIR}"/osmgo-*.aab

if ! git diff --quiet -- "${VERSION_FILE}"; then
    echo
    echo "android/version.properties changed: commit it so the tag build carries the same versionCode."
fi
