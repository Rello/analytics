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

## UI Tests (Playwright)
- The wrapper uses a versioned Chromium-only runtime and reuses the installed
  image when available, building it locally when missing.
- Both full Chromium and its headless shell are included; Firefox and WebKit are not.
- When changing the runtime, update the default image tag in the test wrapper
  and any build helpers to avoid stale images.
- `PLAYWRIGHT_IMAGE` can select a custom image. For a custom Playwright version,
  build with `--build-arg PLAYWRIGHT_VERSION=<version>` and use a distinct image tag.
- Default run:
  - `./tests/run-playwright.sh`
- The Playwright container is self-contained:
  - no local `.playwright-browsers` cache is required after cloning the repository
  - the wrapper builds the local `nextcloud-playwright:1.58.2-chromium-v2` image automatically when it is missing
- Rebuild the local Playwright image manually:
  - `./tests/playwright/build-playwright-image.sh`
- Run the full test suite (stops dependent scenarios at the first failure, then runs the independent accessibility checks):
  - `./tests/run-playwright.sh full`
- Run single scenario e.g. `10` (smoke/navigation):
  - `./tests/run-playwright.sh 10`

Run `./tests/run-playwright.sh tests/playwright/datasource_cache.js` for datasource metadata cache reuse, expiry, concurrent requests, failure retry, stale dropdown protection, and reset on reload.

Supported identifiers:
- `full`, `regression`
- `10`, `smoke`, `navigation`
- `tests/playwright/navigation_delete.js` (mocked report and linked dataset deletion, folder state, Favorites, and explicit Overview clicks)
- `11`, `report`, `create`, `report-create`
- `12`, `group-create`
- `14`, `sidebar-data`, `data`
- `16`, `sidebar-options`, `report-options`
- `21`, `21-filter`, `filter`
- `22`, `drilldown`
- `23`, `sort`
- `25`, `table-options`
- `26`, `chart-options`
- `27`, `refresh`, `auto-refresh`
- `28`, `translate` (deterministic translation API responses; checks the UI and XML parser, not provider quality; requires advertised German and English languages and selects their actual codes)
- `29`, `top-n`, `group-top-n`
- `30`, `chart`, `modal`
- `31`, `thresholds`, `options-thresholds`
- `32`, `panorama-filters` (requires the panorama filters migration)
- `41`, `git`, `datasource-git`
- `42`, `json`, `datasource-json`
- `43`, `csv`, `datasource-csv`
- `44`, `automation-dataload`, `column-picker`, `local-csv`
- `45`, `automation-deletion`, `deletion-automation`
- `46`, `flexible-datasets`, `flexible-storage`
- `47`, `chart-mapping` (field roles, live-data preview, sampling, and dialog lifecycle)
- `48`, `chart-mapping-compatibility` (original report layouts, numeric dimensions, data formats, and unchanged dialog Apply)
- `49`, `table-preview` (table preview, formatting, draft lifecycle, pivot validation, and stable column references)
- `50`, `share`, `navigation-share`
- `51`, `favorites`, `navigation-favorites`
- `52`, `reference-assets` (isolated link-preview asset loading)
- `53`, `panorama-pdf-upload` (safe panorama PDF uploads and overwrite protection)
- `54`, `report-transformations` (shared calculated measures, hidden inputs, sorting, preview, and table-calculation migration)
- `55`, `dialog-keyboard-mobile` (keyboard navigation, modal focus, and mobile report creation)
- `56`, `demo-sales-ranking` (two demo reports sharing one dataset, raw table, Top N, mixed chart, pivot calculations, column order, formatting, indicators, and reload)
- `tests/playwright/datasource_preview.js` (live datasource previews in the wizard and sidebar, unsaved options, and error handling)
- `tests/playwright/json_picker.js` (JSON hierarchy, existing path syntax, live local extraction preview, and picker lifecycle)
- `tests/playwright/time_aggregation.js` (quarterly sums, averages, calendar boundaries, dimensions, and table labels)
- `tests/playwright/chart_export.js` (SVG vector output and visual comparisons, original PNG downloads, chart state restoration, failures, and download dialog)
- `tests/playwright/chart_touch_tooltip.js` (touch and mouse selection on dense line charts with missing dates)
- `tests/playwright/dashboard_number_format.js` (standalone dashboard values, locales, and thresholds)
- `91`, `91-delete`, `report-delete`, `delete`
- `92`, `92-delete`, `group-delete`

Environment variables:
- `BASE_URL` (default: `http://localhost:8035/apps/analytics/`)
- `NC_USER` (default: `admin`)
- `NC_PASS` (default: `admin`)
- Optional pass-throughs for Playwright scripts:
  - `HEADLESS`
  - `REPORT_NAME`
  - `REPORT_SUBHEADER`
  - `GROUP_NAME`
  - `ARTIFACT_DIR`
- Report lifecycle:
  - Every full run generates a unique report and group name, printed at startup and shared by all scenarios in that run.
  - Standalone scenarios generate their own unique names by default.
  - Set `REPORT_NAME` and `GROUP_NAME` explicitly only to reuse an existing test run, such as when resuming with a starting scenario.
  - The filter scenario removes and saves its filters even when an assertion fails, and captures the cleared report as evidence.

Artifacts:
- After each run, the wrapper keeps that run's artifacts and removes older artifacts. An explicit `ARTIFACT_DIR` overrides this cleanup.
- Full run: `tests/ui-artifacts/<timestamp>/`
  - All screenshots for the chained run are written into that one folder.
  - Filenames are prefixed as `<number>_<current_title>_<capture>.png`.

## Business performance demo and bundle imports

Run `ARTIFACT_DIR=/work/tests/ui-artifacts/business-demo ./tests/run-playwright.sh tests/playwright/setup_business_demo.js`
to install or reopen the first-start demo in the configured test account. It retains the result
for manual review. The source is `resources/demo.json`; existing user edits are not overwritten.

Run `ARTIFACT_DIR=/work/tests/ui-artifacts/bundle ./tests/run-playwright.sh tests/playwright/bundle_import.js`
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
