# SPDX-FileCopyrightText: 2026 Marcel Scherello
# SPDX-License-Identifier: AGPL-3.0-or-later

# Sourced by run-playwright.sh. Never point global policy writes at BASE_URL.
NC_USER=admin
NC_PASS="$(openssl rand -hex 16)"
instance="$(docker run --pull=never --rm -d -p 127.0.0.1::80 \
    -v "$ROOT_DIR:/opt/analytics:ro" -e SQLITE_DATABASE=analytics_test \
    -e NEXTCLOUD_ADMIN_USER="$NC_USER" -e NEXTCLOUD_ADMIN_PASSWORD="$NC_PASS" \
    -e NEXTCLOUD_TRUSTED_DOMAINS=host.docker.internal nextcloud:35)"
trap 'docker stop "$instance" >/dev/null' EXIT
port="$(docker port "$instance" 80/tcp)"
BASE_URL="http://host.docker.internal:${port##*:}/apps/analytics/"
export ANALYTICS_ISOLATED_URL="$BASE_URL"

isolated_occ() {
    docker exec -u www-data "$instance" php occ "$@"
}

# Do not prime Nextcloud's web cache before enabling the app from the CLI.
for attempt in {1..90}; do
    if docker exec -u www-data "$instance" test -s /var/run/apache2/apache2.pid; then break; fi
    if [[ "$attempt" == 90 ]]; then echo "Isolated Nextcloud did not start" >&2; exit 1; fi
    sleep 1
done
docker exec -u www-data "$instance" ln -s /opt/analytics custom_apps/analytics
isolated_occ app:disable firstrunwizard
isolated_occ app:enable analytics
docker exec -u www-data -e OC_PASS="$NC_PASS" "$instance" php occ user:add --password-from-env policyuser
# Both keys start absent. The disposable container and its volume are removed even on failure.
isolated_occ config:app:set analytics disabledDataSources --type=string --value=3
