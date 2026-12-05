#!/usr/bin/env bash
# CI only: writes configured=true or configured=false to GITHUB_OUTPUT.
# Until Google Play access is set up (neither variable), the workflow succeeds
# and skips the Play upload with a warning; half a setup is an error.

set -euo pipefail

provider="${GOOGLE_PLAY_WORKLOAD_IDENTITY_PROVIDER:-}"
service_account="${GOOGLE_PLAY_SERVICE_ACCOUNT:-}"

if [[ -z "${provider}" && -z "${service_account}" ]]; then
    echo "::warning::Google Play access is not configured, so nothing was sent to Google Play. See CONTRIBUTING.md."
    echo "configured=false" >>"${GITHUB_OUTPUT}"
    exit 0
fi

if [[ -z "${provider}" || -z "${service_account}" ]]; then
    echo "Set both GOOGLE_PLAY_WORKLOAD_IDENTITY_PROVIDER and GOOGLE_PLAY_SERVICE_ACCOUNT in the GitHub environment; see CONTRIBUTING.md." >&2
    exit 1
fi

echo "configured=true" >>"${GITHUB_OUTPUT}"
