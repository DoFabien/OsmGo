#!/usr/bin/env bash
# CI only: builds the signed Android artifacts into dist/android from the
# release keystore given in the environment (ANDROID_KEYSTORE_BASE64,
# ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD), after
# checking that its certificate matches ANDROID_CERT_SHA256. The keystore only
# exists in a private temporary folder for the duration of the build.
#
# OSMGO_VERSION_CODE, when set, replaces the committed VERSION_CODE inside the
# build (develop builds for the internal track); releases leave it unset.

set -euo pipefail
umask 077

readonly REPOSITORY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

for variable_name in \
    ANDROID_KEYSTORE_BASE64 \
    ANDROID_KEYSTORE_PASSWORD \
    ANDROID_KEY_ALIAS \
    ANDROID_KEY_PASSWORD; do
    if [[ -z "${!variable_name:-}" ]]; then
        echo "Missing Android signing secret: ${variable_name}" >&2
        exit 1
    fi
done

signing_directory="$(mktemp --directory "${RUNNER_TEMP:-/tmp}/osmgo-signing.XXXXXX")"
export ANDROID_KEYSTORE_PATH="${signing_directory}/release.keystore"

cleanup() {
    if [[ -f "${ANDROID_KEYSTORE_PATH}" ]]; then
        unlink "${ANDROID_KEYSTORE_PATH}"
    fi
    if [[ -d "${signing_directory}" ]]; then
        rmdir "${signing_directory}"
    fi
}
trap cleanup EXIT

printf '%s' "${ANDROID_KEYSTORE_BASE64}" |
    base64 --decode >"${ANDROID_KEYSTORE_PATH}"

expected_cert_sha256="$(
    printf '%s' "${ANDROID_CERT_SHA256:-}" |
        tr -d ':' |
        tr '[:upper:]' '[:lower:]'
)"
if [[ ! "${expected_cert_sha256}" =~ ^[0-9a-f]{64}$ ]]; then
    echo "ANDROID_CERT_SHA256 must be a SHA-256 fingerprint." >&2
    exit 1
fi

actual_cert_sha256="$(
    keytool \
        -list \
        -v \
        -keystore "${ANDROID_KEYSTORE_PATH}" \
        -storepass:env ANDROID_KEYSTORE_PASSWORD \
        -alias "${ANDROID_KEY_ALIAS}" |
        sed -n 's/^[[:space:]]*SHA256: //p' |
        head -1 |
        tr -d ':' |
        tr '[:upper:]' '[:lower:]'
)"
if [[ "${actual_cert_sha256}" != "${expected_cert_sha256}" ]]; then
    echo "The Android release keystore certificate is not the expected one." >&2
    exit 1
fi

"${REPOSITORY_DIR}/scripts/build-android-docker.sh"
