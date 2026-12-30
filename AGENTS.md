
# Project Agents.md Guide for OpenAI Codex

This `AGENTS.md` file provides guidelines for OpenAI Codex and other AI agents interacting with this codebase, including which directories are safe to read from or write to.

## Project Structure: AI Agent Handling Guidelines

| Directory       | Description                                         | Agent Action         |
|-----------------|-----------------------------------------------------|----------------------|
| `/vendor`       | Bundled PHP dependencies. | Generated dependency updates only; see below |
| `/l10n`         | Translation files from Transifex.                   | Do not modify        |
| `/js/3rdParty`  | Third-party JavaScript plugins.                     | Do not modify        |
| `/css/3rdParty` | Third-party CSS plugins.                            | Do not modify        |
| `/sample_data`  | Example data for human reference.                   | Irrelevant to agents |
| `/screenshots`  | UI images for documentation purposes.               | Irrelevant to agents |
| `/tests`        | PHPUnit, integration and Playwright tests            | See Testing below    |

## General Guidance

Agents should focus on the core application logic and ignore files or folders marked as third-party, sample, or media-related. All changes should preserve the integrity of external dependencies and translations.

For single-word or otherwise ambiguous translatable strings, add a `// TRANSLATORS:` comment immediately before the translation call when context is needed. Explain the intended meaning, whether the word is a noun or a verb, and its UI context where helpful (for example, “Aggregate” is a verb). Keep hints brief and factual, and put each translation call on its own line so its comment applies to the correct string.

All new user-interface elements must reuse the app's existing templates and shared CSS classes. Before adding custom markup or styling, find the corresponding control or dialog pattern in `templates/` and apply it consistently; extend the shared pattern when no suitable template exists instead of introducing an unstyled native control or a one-off design.

For every user-facing change, add a meaningful one-liner to the corresponding section (Added, Changed, Fixed) in CHANGELOG.md. Technical fixes that do not change user-facing behavior, such as correcting a migration's Doctrine type argument, do not require a changelog entry. Add only one changelog entry per feature or fix: when work on the same change is iterated within a chat, update the existing entry as needed instead of adding another line. Do not add entries to a closed milestone which has a data. if no open milestone exists, add a new section to the changelog.

When fixing a GitHub issue, add the `pending release` label and comment on the issue with a link to the pushed commit.

### Testing

Only add, update, or run tests for changes to key features or fixes to important functional behavior, unless the user explicitly requests testing. Skip tests for purely visual adjustments such as alignment, widths, spacing, colors, or typography.

When testing, follow `tests/INSTRUCTIONS.md` and use the relevant wrapper (`tests/run-unit.sh` or `tests/run-playwright.sh`). Test the change and a relevant rejection or boundary at the smallest layer that can verify the result. For writes, check persisted values and what must stay unchanged.

Name functional Playwright tests `NN_description.js` using an unused number near related tests. Register the same ID in numeric order in `tests/playwright/scenarios.js`. Keep accessibility, infrastructure and manual setup scripts unnumbered.

Reuse shared fixtures, run independently and clean up only IDs created by the scenario in `finally`.

No nodejs or vue components are used. Everything is plain Javascript. 

Do not use ILogger. It is deprecated in favor of Psr\Log\LoggerInterface

When changing a column type in a database migration, pass a Doctrine `Type` object, for example `Type::getType(Types::TEXT)`, to `changeColumn()` or `setType()`. Passing a string such as `'text'` can cause a `TypeError` with the bundled Doctrine DBAL version.

### External datasource compatibility

Nextcloud Tables and Forms each maintain an Analytics datasource in their own repository. For every change to Analytics datasource behavior, review both providers for compatibility, including how they register, define options in `getTemplate()`, and use those options and the user identity in `readData()`. This also applies to changes in the source picker, validation, imports, previews, and scheduled data loads. See the [Tables datasource](https://github.com/nextcloud/tables/blob/HEAD/lib/Analytics/AnalyticsDatasource.php) and [Forms datasource](https://github.com/nextcloud/forms/blob/HEAD/lib/Analytics/AnalyticsDatasource.php).

### Dependency updates and SBOM automation

- Dependency workflow details and manual commands are maintained in [build/SBOM.md](build/SBOM.md). Keep this section as a short guide; update that document when changing the process.
- `composer.lock` records the requested PHP dependency versions; committed `vendor/` files are what the app ships. A lock-file update alone does not update the bundled libraries. Do not hand-edit third-party PHP code; use local Composer installation and the existing pruning hook for authorized dependency upgrades.
- `.github/dependabot.yml` proposes Composer and GitHub Actions version updates only. Install locked PHP libraries locally with `composer install --no-dev --prefer-dist --optimize-autoloader`; its Composer hook applies `build/prune-phpspreadsheet.php`. Review, test, and commit the generated `vendor/` changes locally; see [build/SBOM.md](build/SBOM.md).
- `.github/workflows/sbom-security.yml` regenerates and scans `sbom.cdx.json` on pushes to `master` and manual refresh runs. Weekly runs scan the existing SBOM. Do not manually change SBOM versions to make a finding disappear; `build/generate-sbom.sh` inventories the bundled files and installed package metadata.
- `build/scan-sbom.py` reconciles `sbom-security` issues. A successful workflow means the scan completed, not that no vulnerabilities were found; inspect its report and issues. Let a successful rescan resolve findings after the bundled dependency is fixed. Document applicability decisions before closing a finding as not planned.
- Dependabot does not update loose JavaScript files in `js/3rdParty`. Those require an explicitly requested dependency update. Unknown versions and PHP/Nextcloud version ranges remain coverage gaps, not clean scan results.

### WhatsNew Migrations

When adding release notes for the `/whatsnew` endpoint, create a dedicated migration in `lib/Migration` that inserts one row into `analytics_whats_new`.

- Use the current app version from `appinfo/info.xml` as the `version` value, for example `6.4.0`.
- Name the migration with the numeric app version and timestamp pattern used by existing migrations, for example `Version6400Date20260604100000.php`.
- Add the standard SPDX header for new files.
- Inject `OCP\IDBConnection` in the constructor and insert the row in `postSchemaChange()`.
- Store `data` as the existing JSON structure with `changelogURL` and `whatsNew` keys. Provide at least `en` and `de` entries, each with `regular` and `admin` arrays.
- Keep `admin` consistent with previous entries unless the release note is admin-specific: English `New Features apply to users`, German `Nur User Features`.
- Do not add this migration to the `CHANGELOG.md`.

### License Header

Every new file needs to get a SPDX header in the first rows according to this template.
The year in the first line must be replaced with the year when the file is created (for example, 2026 for files first added in 2026).
The commenting signs need to be used depending on the file type.
If a file can not get a header like svg images, these need to be added to the REUSE.toml file.

```plaintext
SPDX-FileCopyrightText: <YEAR> Marcel Scherello
SPDX-License-Identifier: AGPL-3.0-or-later
```
