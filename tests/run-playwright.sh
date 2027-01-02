#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
UI_ARTIFACT_ROOT="${ROOT_DIR}/tests/ui-artifacts"

PLAYWRIGHT_IMAGE="${PLAYWRIGHT_IMAGE:-nextcloud-playwright:1.58.2-chromium-v2}"
BASE_URL="${BASE_URL:-http://localhost:8035/apps/analytics/}"
NC_USER="${NC_USER:-admin}"
NC_PASS="${NC_PASS:-admin}"

SCENARIO="${1:-full}"
START_AT="${2:-}"
SCRIPT_PATH="tests/playwright/full_regression.js"
if [[ "$SCENARIO" == *.js ]]; then
  SCRIPT_PATH="$SCENARIO"
fi

if [[ ! -f "${ROOT_DIR}/${SCRIPT_PATH}" ]]; then
  echo "Script not found: ${SCRIPT_PATH}" >&2
  exit 2
fi

mkdir -p "${UI_ARTIFACT_ROOT}"

if ! docker image inspect "${PLAYWRIGHT_IMAGE}" >/dev/null 2>&1; then
  echo "Playwright image ${PLAYWRIGHT_IMAGE} is missing. Building a local self-contained runtime..." >&2
  "${SCRIPT_DIR}/playwright/build-playwright-image.sh" "${PLAYWRIGHT_IMAGE}"
fi

unset ANALYTICS_ISOLATED_URL
case "$SCENARIO" in
  57|admin-datasources|tests/playwright/57_admin_datasources.js|58|admin-usage|tests/playwright/58_admin_usage.js|59|recently-opened|tests/playwright/59_recently_opened.js|60|overview|tests/playwright/60_overview.js|isolated)
    source "$SCRIPT_DIR/playwright/fixtures/isolated-nextcloud.sh"
    ;;
esac

DOCKER_ARGS=(
  -e ANALYTICS_ISOLATED_URL
  --rm
  --init
  --ipc=host
  --network host
  --entrypoint node
  -v "${ROOT_DIR}:/work"
  -w /work
  -e AXE_REPORT_ID -e AXE_PANORAMA_ID
  -e NODE_PATH=/app/node_modules
  -e "BASE_URL=${BASE_URL}"
  -e "NC_USER=${NC_USER}"
  -e "NC_PASS=${NC_PASS}"
)

if [[ -n "${HEADLESS:-}" ]]; then
  DOCKER_ARGS+=(-e "HEADLESS=${HEADLESS}")
fi
if [[ -n "${REPORT_NAME:-}" ]]; then
  DOCKER_ARGS+=(-e "REPORT_NAME=${REPORT_NAME}")
fi
if [[ -n "${GROUP_NAME:-}" ]]; then
  DOCKER_ARGS+=(-e "GROUP_NAME=${GROUP_NAME}")
fi
if [[ -n "${REPORT_SUBHEADER:-}" ]]; then
  DOCKER_ARGS+=(-e "REPORT_SUBHEADER=${REPORT_SUBHEADER}")
fi
if [[ -n "${START_AT}" ]]; then
  DOCKER_ARGS+=(-e "PLAYWRIGHT_START=${START_AT}")
fi
if [[ -n "${ARTIFACT_DIR:-}" ]]; then
  DOCKER_ARGS+=(-e "ARTIFACT_DIR=${ARTIFACT_DIR}")
else
  HOST_ARTIFACT_DIR="$(mktemp -d "${UI_ARTIFACT_ROOT}/$(date +%Y%m%d_%H%M%S)_XXXXXX")"
  DOCKER_ARGS+=(-e "ARTIFACT_DIR=/work/tests/ui-artifacts/$(basename "${HOST_ARTIFACT_DIR}")")
fi

docker run "${DOCKER_ARGS[@]}" "${PLAYWRIGHT_IMAGE}" "${SCRIPT_PATH}" "$SCENARIO"
