# Test Instructions

This project runs tests in containers for reproducibility.

## Prerequisites
- Docker daemon running locally with host networking enabled for Playwright to reach Nextcloud 35 and Client Push

## Unit Tests (PHPUnit)
- Build the local PHPUnit image:
  - `./tests/phpunit/build-phpunit-image.sh`
- Run full suite:
  - `./tests/run-unit.sh`

Notes:
- Default container image: `php-with-phpunit:latest`
- Override image if needed:
  - `PHPUNIT_IMAGE=my-image:tag ./tests/run-unit.sh`

## Share audit integration

Run against the development Nextcloud database:

```sh
docker exec -u www-data nc35-app-1 php /var/tmp/own_apps/analytics/tests/integration/share-audit.php
```

Requires the development `admin` user and the mounted checkout. Verifies the five share audit events, secret exclusion, duplicate/no-op suppression, authorization, and cascade revocations. Captures audit events without publishing them and rolls back all fixture database changes.

## Schema migration compatibility

Run the following in either the Nextcloud 34 or 35 development container:

```sh
docker exec -u www-data nc35-app-1 php /var/tmp/own_apps/analytics/tests/integration/schema-repair.php
```

Replays schema migrations and checks legacy sharing/dataload repair and idempotency
using in-memory schemas only. No live database changes are made.

## Database integration

Run these against the mounted checkout in a development Nextcloud instance.
The scheduling and migration scripts roll back their fixtures. The flexible
storage script tests a real commit and removes its dataset in `finally`.

```sh
docker exec -u www-data nc35-app-1 php /var/tmp/own_apps/analytics/tests/integration/flexible_storage_db.php
docker exec -u www-data nc35-app-1 php /var/tmp/own_apps/analytics/tests/integration/scheduled-deletion.php
docker exec -u www-data nc35-app-1 php /var/tmp/own_apps/analytics/tests/integration/admin-usage.php
docker exec -u www-data nc35-app-1 php /var/tmp/own_apps/analytics/tests/integration/user-migration.php
```

These cover SQL aggregation and replacement rollback, unmatched records in both storage modes, scheduled deletion and
its surviving rows, and user export/import with new report and dimension IDs.

## UI Tests (Playwright)
- The wrapper uses a versioned Chromium-only runtime and reuses the installed
  image when available, building it locally when missing.
- Both full Chromium and its headless shell are included; Firefox and WebKit are not.
- When changing the runtime, update the default image tag in the test wrapper
  and any build helpers to avoid stale images.
- `PLAYWRIGHT_IMAGE` can select a custom image. For a custom Playwright version,
  build with `--build-arg PLAYWRIGHT_VERSION=<version>` and use a distinct image tag.

### Selecting checks

Use a disposable Nextcloud account for connected and remote scenarios. Supply
`NC_USER` and `NC_PASS` in the environment. The development defaults are
`admin` and `admin`. The default `BASE_URL` is `http://localhost:8035/apps/analytics/`.
Use one session at a time for accessibility checks, which change real preferences.

| Command | Scope |
|---|---|
| `node --test tests/playwright/runner.test.js` | Registration, results and fixture handling without a browser. Also runs via `./tests/run-playwright.sh tests/playwright/runner.test.js`. |
| `./tests/run-playwright.sh local` | Asset loading, PDF upload, touch tooltips, dashboard formatting, data load selection and time aggregation without Nextcloud. |
| `./tests/run-playwright.sh connected` | Scenarios against Nextcloud, including 15 (`classic_writes`) for V4 row readback, rejected writes and deletion. |
| `./tests/run-playwright.sh remote` | GitHub and external JSON/CSV tests (38 and 41–43). Nextcloud must be able to reach GitHub. |
| `./tests/run-playwright.sh full` | Default. Runs all three groups. `regression` is an alias. |
| `./tests/run-playwright.sh full 26` | Start at scenario 26 with fresh fixtures. |
| `./tests/run-playwright.sh 14` | Run one scenario by ID, alias or script path. |

Register each scenario once in [scenarios.js](playwright/scenarios.js), which
lists IDs, aliases, groups and execution order. Functional tests run in numeric
order. Names such as `bundle_import` work as aliases for single runs and resume
points. Accessibility runs last in the full suite. The retained business demo and
legacy Panorama setup require explicit invocation as described below.
Scenario 28 stubs translation responses and requires advertised German and
English language support. It reports a skip when translation is disabled.
Scenario 32 requires the Panorama filters migration.

### Isolated scenarios

Run `./tests/run-playwright.sh 57` separately with the local `nextcloud:35` image.
This scenario changes settings for all users. The wrapper ignores the configured
server and credentials, starts a disposable SQLite instance on a random loopback
port and removes it on exit. The isolated group is excluded from normal suites.
Run `./tests/run-playwright.sh 58` to check admin-only usage totals and dataset
details on a disposable instance. Run `./tests/run-playwright.sh 59` for recently
opened items, including access revocation, without changing your own history.
Run `./tests/run-playwright.sh 60` for overview search, navigation and Quickstart.
Use `./tests/run-playwright.sh isolated` for all four.

### Isolation and results

- Suites start one Chromium process. Each scenario gets a separate connection and browser context.
- Use the shared [fixtures](playwright/fixtures/) to create fresh data. Capture IDs from creation responses, verify changes by ID and release owned objects in `finally`. Scenarios 91 and 92 test deletion with a surviving sibling.
- `REPORT_NAME` and `GROUP_NAME` are name prefixes. They do not select existing objects. The wrapper also accepts `REPORT_SUBHEADER`, `HEADLESS` and `ARTIFACT_DIR`.
- Suite execution continues after failures. A nonzero child exit, invalid output or page exception fails the suite. A skip needs a reason and makes an otherwise successful run `PARTIAL`. Layout warnings are advisory.
- Each invocation gets its own directory under `tests/ui-artifacts/`. Suite `results.json` includes counts, per-scenario durations and diagnostics. Older runs are retained. Set `ARTIFACT_DIR` to an explicit container path under `/work/` to choose a destination.

## Business performance demo and bundle imports

Run `ARTIFACT_DIR=/work/tests/ui-artifacts/business-demo ./tests/run-playwright.sh tests/playwright/setup_business_demo.js`
to install or reopen the first-start demo in the configured test account. It retains the result
for manual review. The source is `resources/demo.json`; existing user edits are not overwritten.

Run `ARTIFACT_DIR=/work/tests/ui-artifacts/bundle ./tests/run-playwright.sh 13`
for bundle/file import, shared datasets, header filter remapping, single-report compatibility,
and first-start navigation/reuse checks. The test removes its own imported objects afterward.
Run `./tests/run-unit.sh --filter 'BundleDefinitionTest|BundleImportServiceTest|ReportServiceTest'`
for format validation, rollback, and report service checks. See `docs/bundles.md` for the format.

## License Compliance (REUSE)
- Run REUSE lint:
  - `./tests/run-reuse.sh`

Notes:
- Default container image: `fsfe/reuse`
- Override image if needed:
  - `REUSE_IMAGE=fsfe/reuse:latest ./tests/run-reuse.sh`

## Legacy Panorama Layout Compatibility

This scenario creates a temporary panorama with the original saved HTML layout,
checks that all four reports render, saves it as `layoutId: 3`, and reloads it.
It deletes the temporary panorama afterwards and does not modify its referenced reports.
The local instance must run the current app version and have internal reports owned by `admin`.

```sh
mkdir -p tests/ui-artifacts/legacy-panorama
docker exec -i -u www-data nc35-app-1 php \
  < tests/playwright/fixtures/create_legacy_panorama.php \
  > tests/ui-artifacts/legacy-panorama/fixture.json
ARTIFACT_DIR=/work/tests/ui-artifacts/legacy-panorama \
  ./tests/run-playwright.sh tests/playwright/panorama_legacy_layout.js
```

## Generic OCS configuration API

Run `./tests/run-unit.sh --filter 'ApiControllerTest|ApiConfigurationServiceTest|ReportServiceTest|DataloadServiceTest'` for OCS routes, request protection, native options, omitted fields, clearing, source secrets, invalid references, rollback and schema contracts.

Run `./tests/run-playwright.sh 17` for isolated HTTP create/read/update operations across all resources, visualization validation, classic/flexible data, later-call failures and rendered/reloaded reports and Panoramas. It removes its own objects.

Run `docker exec -u www-data nc35-app-1 php /var/tmp/own_apps/analytics/tests/integration/ocs-configuration-permissions.php` for ordinary HTTP Basic authentication, nested dataset group discovery, and owned/shared/inaccessible permissions. Credentials stay in memory and both temporary users/objects are removed.

## Accessibility checks

Every full run includes these checks automatically, including resumed runs.
Run `./tests/run-playwright.sh accessibility` to isolate them. Use a test account that follows
the system theme. The shared Playwright image includes axe-core.
The scenario scans Analytics navigation and content on the desktop overview
and with the mobile drawer open, then a report and a Panorama. It runs each
view in light mode, dark mode, light mode with OpenDyslexic and light mode
with Arabic RTL. Use a dedicated test account without concurrent sessions.
The last two profiles change real Nextcloud preferences through the settings
UI and restore them in a finally block. After a forced interruption check
the account’s font and language before running again.

Geometry checks flag possible overflow, clipping, overlap, covered controls
and misplaced navigation. Review orange numbered warnings against the JSON
`layout.warnings` array. Red numbers follow the warnings in axe violation
node order. The original PNG is retained alongside the annotated copy.
Layout warnings alone do not fail the run.

It prefers Sales ranking and Business performance, falling back to the first
entry of each type. Choose pages with visible charts or tables explicitly with
`AXE_REPORT_ID=301 AXE_PANORAMA_ID=81 ./tests/run-playwright.sh accessibility`
using IDs from your instance. It checks the theme
background before scanning. PNG and JSON files are saved in the run’s `accessibility/` subdirectory. Violations fail the run after all scans. Review
`incomplete` results manually. Screenshots are evidence only. Canvas text is
outside the scope of these DOM checks.
