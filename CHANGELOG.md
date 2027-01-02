# Changelog

## Unreleased

### Added
- Reopen recently viewed reports, Panoramas and datasets from the overview.
- Choose a decimal comma or point for local and external CSV files. Existing reports keep their current settings. [#627](https://github.com/Rello/analytics/issues/627)
- Let administrators choose which data sources are available for live reports and imports.
- Show administrators report counts, data loads, dataset sizes and warnings about unmatched records or missing owners.
- Show data source icons in admin settings and include their URLs in the OCS catalogue.
- Create and update reports, datasets, data loads and Panoramas through the OCS API.
- Add support for the Nextcloud Assistant Agent.
- Let administrators filter Analytics sharing events in the Nextcloud 36 audit log. [#630](https://github.com/Rello/analytics/pull/630) by @AndyScherzinger

### Changed
- Find items with overview search, browse larger favorites and collapse Quickstart. The overview now hosts the New menu and introduction.
- Create reports in three steps with searchable templates, a column chart by default and a preview that follows the selected chart settings.
- Insert variables with the `{ }` button in report headers, dataset names, manual entries, filters, thresholds, file paths and custom CSV columns.
- Group linked reports and record counts in dataset settings and give the Assistant description more space.
- Save or cancel changes to an automation’s schedule, column mapping and data source together.
- Refresh the introduction and desktop layout, with consistent form fields, focus indicators and dialog controls.
- Rename “Local” data sources to “Nextcloud Files” and use “CSV” consistently.
- Store up to ten decimal places in classic datasets.
- Update PhpSpreadsheet to 5.13.0 for spreadsheet import and formula fixes.

### Fixed
- Wait for reports and Panoramas to finish saving before leaving, keep failed edits open for retry and ignore late responses from the previous view.
- Reveal the selected item in the sidebar when opening it from the overview and keep folders open after deletions.
- Save template settings with the report, exclude folders from dataset choices and make new datasets searchable immediately.
- Warn before replacing data, stop if the saved automation has changed and report the number of records deleted.
- Keep existing rows when a replacement data load fails in a classic dataset.
- Keep the Automation tab accessible by keyboard and show deletion jobs even when data sources fail to load.
- Prevent duplicate runs within each start-of-day or end-of-day window.
- Preserve decimal precision when importing CSV values and summing rows with the same dimensions.
- Use the last column as the value in classic file imports and report rows that failed to import.
- Keep the selected worksheet when a file path changes and flag missing sheets.
- Preserve small percentages in spreadsheet imports. [#637](https://github.com/Rello/analytics/pull/637) by @monlex13
- Resolve relative dates and quarters for date and datetime columns in flexible datasets.
- Preserve Boolean values in flexible datasets so reports group and sort them correctly. [#636](https://github.com/Rello/analytics/pull/636) by @and910805
- Compare thresholds against unrounded values in tables and KPIs and recognize decimal commas in notifications and chart lines.
- Preserve multiline options in previews and keep selected CSV columns when the picker closes before loading.
- Fit previews and data load simulations to the window and show a single Close button.
- Show favorite Panoramas on the dashboard and keep dashboard charts independent of open reports.
- Group dashboard data before limiting chart points and distinguish errors and empty results from zero values.
- Reject OCS updates with unsupported schedules or Panorama filters that reference removed reports.
- Include the Nextcloud installation path in report and Panorama links returned by the OCS API.
- Correct the OpenAPI definition for flexible column names and dimensions without a default aggregation.
- Remove all Analytics data when deleting a user from the command line.
- Redirect visitors to sign in when a public report link has been revoked.
- Associate data source fields with their labels so screen readers announce the field names.
- Align the Data sources and Usage sections in admin settings.
- Keep mobile navigation fully visible, align icons in right-to-left layouts and preserve the start of mixed-direction labels.
- Improve dark mode contrast for Quickstart labels and legends in gauge, doughnut and grouped charts.
- Correct the spelling of JavaScript in the app and public report pages. [#629](https://github.com/Rello/analytics/pull/629) by @rakekniven

## 7.3.0 - 2026-11-25

### Added
- Import related datasets, reports, folders, and Panoramas together in a JSON bundle. First-time setup uses a bundle to install the six-tile Business performance demo.

### Changed
- Show datasource previews and data load simulations as tables, with expandable raw data for troubleshooting.
- Reuse datasource settings for 60 seconds when reopening editors and group Tables views under their parent table in the source picker.
- Simplify Panorama presentation controls and use smaller color markers in chart legends.
- Update PhpSpreadsheet to 5.11.0 for spreadsheet reader and formula fixes.

### Fixed
- Keep line chart highlights and tooltip values on the same date when tapping or hovering between points.
- Stop deletion jobs with missing or invalid filters before they can remove dataset rows.
- Reject unavailable datasource dropdown selections when saving reports or data loads, importing data loads, and previewing data.
- Restore inherited permissions for reports and Panoramas in shared folders so recipients with edit permission can change filters.
- Repair legacy sharing and data load columns during upgrades and correct schema checks on Nextcloud 35.
- Improve keyboard access, labels, contrast, and list navigation for report and dataset controls. Screen readers can also read chart-only reports as tables.
- Fit Panorama tiles to smaller windows, keep long text scrollable, and preserve currency, percentage, and decimal formatting in KPIs.

## 7.2.0 - 2026-10-29
### Added
- Panorama header filters with per-variable visibility, reset, and compact, collapsible configuration.
- Switch panorama pages with horizontal scrolling or Shift+mouse wheel.
- Record share creation, revocation, and changes to permissions, passwords, and embedding domains in the Nextcloud admin audit log.
- Download charts as editable SVG files alongside PNG exports.
- Scoring/weighting in calculated measures.
- Exclude multiple exact values with the “not in list”.
- Group time-based data by calendar quarter.

### Changed
- Simplify panorama editing.
- Refine chart styling with softer axis labels, fewer grid lines, rounded unstacked bars, and fewer Y-axis labels in small charts.
- Opening a report subfolder closes other report folders while keeping its parent folders open.
- Increase the external datasource connection timeout from 10 to 30 seconds.

### Fixed
- Remove obsolete panorama filter mappings when reports are replaced or pages deleted, including filters with no remaining reports.
- Allow panorama filter visibility changes when reports are unavailable or disabled filters have outdated dimensions.
- Correct panorama chart resizing after fullscreen or window changes, and center charts below their titles.
- Preserve values containing | during aggregation without splitting columns or merging groups.
- Keep Columns dialog validation errors visible above the action buttons.
- Re-index all AI-enabled datasets when Context Chat requests an initial import.

## 7.1.0 - 2026-10-21
### Added
- Visual field picker for JSON datasources, with a browsable hierarchy and selection preview.
- Preview live datasource data from the report wizard and sidebar before saving.
- OCS endpoints to list accessible reports and owned datasets, retrieve report metadata and filtered data including shared reports, and add or delete dataset rows.

### Changed
- Clarify ambiguous report actions, chart and data terminology, and placeholders with translator comments.
- Simplify folder navigation and icons, using the URL to select content and keeping Overview groups collapsed.

### Fixed
- Fit report title, subheader, and group fields to the report wizard's left column.
- Update bundled Moment.js to 2.31.0 and PhpSpreadsheet to 5.10.0 to address security vulnerabilities, including CVE-2026-17495 in Moment.js.
- Restore report tiles for recipients of shared panoramas.

## 7.0.2 - 2026-10-12
### Fixed
- Restore panorama tiles for saved layouts using the original page header markup.

## 7.0.1 - 2026-10-12
### Fixed
- Restore existing external reports after upgrading by clearing obsolete internal dataset references.

## 7.0.0 - 2026-10-11
### Added
- Smart Picker can show live report charts and tables.
- New interactive chart and table configuration with live-preview.
- Spreadsheet: Select a worksheet from a dropdown.
- API endpoint for deleting legacy dataset rows.
- Persist aggregation and disaggregation chart functions.
- More complex demo reports.

### Changed
- Match navigation hover and selection styling to Nextcloud 35, preserving indentation and a rounded selection stripe.
- Simplify navigation icons.
- Configure sorting in Columns; remove the duplicate Sort order dialog.
- Update bundled DataTables to v3.0.3 and remove the jQuery dependency.
- Store report option data as longtext instead of varchar(1000).
- Various UI and UX improvements

### Fixed
- Show the panorama save icon after adding or editing text in a tile.
- Match dashboard last values to the report's number formatting, including integer zero and saved column formats.
- Show the Chart options menu indicator when custom appearance, field mapping, model, or series settings are saved.
- Prevent incompatible Top N and calculated-measure settings and show report errors without getting stuck loading.
- Preserve descending and ascending sorting when a dimension is excluded from a report.
- Keep panorama PDF titles and subtitles clear of the exported charts.
- Make report dialogs and wizard navigation operable by keyboard, with focus restoration and Escape to close, while preserving toolbar icon spacing.
- Fit report creation fields and guidance within narrow mobile screens.
- Selecting a distinct value with spaces in a report dropdown no longer adds quotes when saving data.
- Preserve External JSON table text and numeric values when another row contains a date-like string #590.
- Keep panorama PDF cloud exports in the selected folder and prevent overwriting existing files.
- Restore table footer totals and saving table options with DataTables 3.
- Enable panorama layout changes and page deletion only while editing.
- Scale panoramas on mobile screens and align page headers with their tiles.
- Restore access to the Analytics navigation on mobile browsers, including the Overview dashboard #592.
- Normalize spreadsheet dates for reliable chart parsing and render them in the viewer's local format #589.
- Make aggregation and disaggregation series labels available for translation #593.
- Require HTTPS when using Basic Authentication with external JSON data sources.
- Match navigation and navigation-menu icon colors to their labels in light and dark themes.
- Export panoramas using a consistent light theme in PDFs.
- Use the standard Analytics dialogs for choosing panorama reports and layouts, with all layout previews visible.
- Ask for confirmation before deleting the current panorama page.
- Normalize primary and secondary button colors and action ordering across screens and dialogs.
- Update the browser title when selecting a panorama.
- Preserve slashes in Nextcloud Tables names and ignore malformed entries in the grouped data source selector.

## 6.8.1 - 2026-08-27
### Fixed
- Restore visualizations on Nextcloud 35 without relying on the removed global Underscore library.
- Load the bundled Moment library before Analytics dashboard widgets on Nextcloud 35.
- Restore panorama picture selection without relying on the removed `OC.Files.Client` API.

## 6.8.0 - 2026-08-25
### Changed
- Group Nextcloud Tables and their views in the data source selector, showing the table name when collapsed and "Entire table" in the open menu.
- Respect Nextcloud's administrator setting for external data sources hosted on the local network #579.

### Fixed
- Restore PDF export for panoramas #584.
- Open the column picker for empty data sources and show their columns without preview values.
- Load the bundled Moment library before visualizations on Nextcloud 35.

## 6.7.2 - 2026-08-14
### Fixed
- NC35 command signature

## 6.7.1 - 2026-07-19
### Fixed
- Keep table footer totals aligned with their columns after column reordering.
- Evaluate table calculated columns after the selected row or pivot layout without changing references during column reordering.
- Improve chart and report table contrast when using dark mode.
- Keep the report wizard navigation arrows visible with customized theme colors.
- Preserve matching headers and rows when local CSV data sources contain only two columns.
- Invalidate cached external report layouts when saved report options change.
- Persist chart legend visibility and trigger report saving for all legend selections.

## 6.7.0 - 2026-07-13
### Added
- Custom calculated-column formulas can round values with ROUND(value) or ROUND(value, decimals).
- Local datasource file paths can use date text variables and formatting through an opt-in filename editor.
- Reusable script for generating the CycloneDX SBOM from the bundled dependencies.

### Changed
- Compact the column-selection dialog and align its visibility switches with the other settings.
- Update PhpSpreadsheet to the 5.x release line.
- Update bundled jsPDF to v4.2.1.
- Only send scheduled data load error notifications when the complete load fails.

### Fixed
- Make the OK action in delete confirmation dialogs the default keyboard action.
- Reject oversized spreadsheet ranges before PhpSpreadsheet parses their coordinates.
- Preserve custom chart-series colors when saving charts without legend items.
- Return a readable simulation error when a dynamic local datasource file does not exist.
- Preserve unsaved per-series chart options when changing the analytics model.
- Various security hardenings

## 6.6.0 - 2026-07-07
### Added
- Calculated columns can use fixed-value formulas and appear as chart series for the time-series chart model.

### Fixed
- Allow historical database migrations to run on Nextcloud 33.
- Keep dataload execution successful when optional context chat indexing fails.
- Respect Analytics app group restrictions when publishing and rendering activity entries.

## 6.5.1 - 2026-06-25
### Added
- GitHub datasource can query container package metadata with tags.

### Fixed
- Harden ownership checks and external datasource handling for security audit findings.
- Show GitHub 403 API errors instead of always reporting rate limits.
- Allow same-column negative filters to exclude rows from positive filter matches.

## 6.5.0 - 2026-06-17
### Fixed
- Add composite database indexes for filtered facts queries.
- Lazy loading for external data source metadata.
- Allow user migration imports when older archives do not contain Analytics migrator metadata.
- Show all chart series values for the hovered column with Chart.js 4 tooltips.

## 6.4.0 - 2026-06-04
### Added
- Flow operations can trigger a dataload and pass the file name.
- Timestamp for local CSV and JSON data loads can be read from filename.

### Fixed
- activity and notification deprecation warning for unhandled events.
- Restore the PHPUnit configuration required by the local unit test wrapper.
- Keep the startup splash screen inside the content frame.
- Nextcloud Dashboard does not show the Analytics reports #573
- API returns error code 9003 when using v3.0 or v4.0 #572
- Allow multiple report filters for the same dimension to be combined.

## 6.3.4 - 2026-05-12
### Changed
- Update bundled DataTables to v2.3.8.
- Include own jQuery v4.0

### Fixed
- Register the notification notifier through the bootstrap context for Nextcloud 34 compatibility.
- Remove remaining jQuery shorthand usage from user guidance scripts.

## 6.3.3 - 2026-05-12
### Fixed
- Prevent template rendering errors on Nextcloud 34 by using the documented `image_path()` helper.
- Fix share link rendering on Nextcloud versions where deprecated `OC` host helpers are removed.

## 6.3.2 - 2026-05-02
### Added
- UI for custom columns in the column picker.

### Fixed
- Seed new report cache versions to prevent stale browser cache hits.
- Sidebar data load not responding.
- Render table values formatted as URLs or `Title (URL)` text as clickable links.

## 6.3.1 - 2026-04-10
### Fixed
- user migration ignored data loads
- favorites error
- test case fixes
- code hardening

## 6.3.0 - 2026-04-08
### Added
- visual UI for creating calculated columns
- `not contains` report filter operator with wildcard support for excluding matches
- migration of Selenium to Playwright UI lifecycle coverage

### Changed
- new layouts for chart and table option dialogs
- UI unification
- code hardening

### Fixed
- Can't change report title after copying #571
- Restore the collapsed sidebar section right-arrow icon by shipping the missing asset again
- Render the filter dialog Wiki help text as a clickable link instead of showing raw placeholders
- Run first-start demo imports sequentially to avoid false import-failed errors after creating the sample reports
- Prevent duplicate favorite widgets on the start screen when overlapping favorites loads complete out of order

## 6.2.1 - 2026-03-17
### Fixed
- Fix `/whatsnew` crashes on Nextcloud 33 by using `executeQuery()` in `WhatsNewMapper`
- Persist wizard dismissal for demo imports to prevent re-importing demo reports on every startup

## 6.2.0 - 2026-03-15
### Added
- Data sources can offer report templates within the wizard
- Startup splash screen
- Playwright UI and PHPUnit and testing
- Reusable REUSE lint wrapper script for local test runs

### Changed
- Automatically import demo reports on first app start for each user
- Open the layout chooser immediately after creating a new panorama
- Enter panorama edit mode automatically after selecting the first layout on a newly created panorama
- Enable/disable data aggregation in the column selection dialog
- Add a template/own-report chooser as the first report wizard step
- Shorten time aggregation labels to the relevant year/month/day granularity

### Fixed
- Prevent new panoramas from reusing page content/layout from previously edited panoramas
- Keep aggregated numeric values when rows with empty/null values are merged after removing columns
- Ignore stale drilldown column-selection indices that no longer map to dimensions after report dimension changes
- Normalize GitHub datasource HTTP error payloads to always return an empty data array
- Stop report loading spinner and show an explicit error when `/data` requests fail

## 6.1.0 - 2026-02-18
### Added
- Caching also for data sources. (Can be implemented by data source owner)
- TTL based caching for GitHub, External CSV and External JSON
- File-change based caching for local Spreadsheet, CSV and JSON datasources
- Chart options now include a doughnut label style setting (percentage vs. absolute value)
- Use native color picker inputs in chart options for data series colors

### Fixes
- Dark Mode: Settings element does not adapt text color #565
- Harden filter column handling to block unsupported identifiers
- Fix public chart only link
- Preserve chart option callback functions (e.g. datalabel formatters) during option composition
- Harden panorama ownership checks to prevent unauthorized read/update/delete access
- Guard browser cache access when localStorage is unavailable (e.g. Android WebView)
- Disable datasource cache validation for dataload execution paths to prevent not-modified responses during background imports

### Changed
- Prepare chart option handling for future enhancements
- Add a datasource-grouped template selector to wizard step 1 and sync it with step 2 selections

## 6.0.2 - 2025-12-30
### Fixed
- php 8.5 compatibility fix
- Prevent double submissions by showing busy indicators during report and data imports
- Nullpointer in DataloadController::importFile() #560 #555
- Extend filter variable replacement tests with multiple filter cases
- Update filter option handling for BETWEEN case #559 @[joleaf](https://github.com/joleaf)
- XSS protection
- file import cause double reports #554
- Cache not use for dashboard
- Icon fixes

## 6.0.1 - 2025-09-19
### Fixed
- NC32 compatibility

## 6.0.0 - 2025-09-18
### Added
- Performance: Cache report data in the browser (using ETag & If-None-Match) #535
- Warn about unsaved changes before leaving a report
- OCS endpoint to create reports from csv files via files clients

### Changed
- Time aggregation on all key figures and not only the last one
- Replace controller HTTP annotations with PHP attributes
- Update warning indicators to use Nextcloud 32 contrast variables

### Fixed
- Hide menu bar and show loading spinner while reports are loading
- Fix PHP 8.4 deprecation warnings #534 @[robertoschwald](https://github.com/robertoschwald)
- Date formatting on all table rows (not stopping after empty cells)
- Fix double report execution after wizard close
- Correct drilldown aggregation for numeric dimension indices
- Fix threshold copying when saving report as copy

## 5.8.0 - 2025-07-29
### Added
- Threshold lines in charts using Chart.js annotation plugin
- Show installed version in navigation bar
- Inline rename for all navigation items
- Group sharing for panoramas
- Smart picker shows panoramas and reports

### Changed
- Performance tweaks
- Threshold configuration moved to report menu

### Fixed
- Localized numbers with comma separators now evaluate correctly in thresholds

## 5.7.1 - 2025-07-15
### Fixed
- Analytics not starting due to not executed migration #514
- Smart picker not working #513
- Context Chat issue
- Favorite reports in subfolders appearing twice

## 5.7.0 - 2025-07-11
### Added
- Unified navigation showing panoramas and reports together
- Collapsible sections for favorites, panoramas and reports
- Improved CSS styling for multi-level navigation
- Persist navigation open state
- Dashboard favorites list now also shows panoramas

### Changed
- UI cleanup
- Refreshed modal dialog styling with subtle animations
- "New report" button renamed to a generic "New" selector with type options
- Move share dialog from sidebar to own popup
- Only one navigation section can be open at a time
- Favorites are fetched in parallel for improved load times
- New icons
- Bigger tooltip hover distance #492

### Fixed
- Navigation updates instantly when items are created or deleted without reloading
- Navigation keeps Favorites open and only one other section expands at a time
- Newly created items open immediately and appear in the correct navigation section

## 5.6.2 - 2025-06-10
### Fixed
- Date thresholds now evaluate correctly in tables
- Reload report after threshold modifications
- Highlight selected threshold row in sidebar

## 5.6.1 - 2025-06-09
### Fixed
- Threshold validation for numbers with thousands separator

## 5.6.0 - 2025-06-09
### Added
- Ordering of thresholds (validation sequence) #479
- Enable editing of existing thresholds #477
- Add legend selection for reports in panoramas #482
- Add timeSeries data model for e.g. Health data #483
- Add active option indicators in report menu #485
- Various unit tests

### Changed
- Allow thresholds on any column #474
- **Attention**: existing thresholds are affected. See change [here](https://github.com/Rello/analytics/pull/474) for details
- API v4 for will add %currentDate% as Y-m-d - see wiki
- Change HTML grabber datasource to curl
- Highlight selected report in panorama modal #484

### Fixed
- legend "undefined" in doughnut chart

## 5.5.0 - 2025-05-26
### Added
- dynamic filter for quarters (e.g. %last quarter%)
- Add Top N +others grouping #460
- Add time grouping feature #464
- Show all button in chart legend #473
- Support multiple rows in filter dialog #472
- Order of thresholds can be arranged with drag & drop #474

### Changed
- JSON data source: remove column limit
- Refactor filter dialog to use Notification framework #452
- Refactor drilldown dialog to use Notification framework #462
- Limit filter removal action to icon #470

### Fixed
- fix warning for importing less than 3 columns
- new Panorama page button not working
- Filter not working when text has "," #441
- Adjust chart height when table hidden #445d
- Shared Panorama permission handling #428
- Print layout #302
- Activities not shown correctly

## 5.4.0 - 2025-04-29
### Added
- funnel chart type
- option to sort by any column

### Changed
- Chart.js  v4.4.9

### Fixed
- incorrect aggregation of Nextcloud Table data
- dynamic font color in colored input fields
- aggregated values not shown correctly
- Undefined array key "operation" FlowOperation #440

## 5.3.0 - 2025-03-20
### Added
- Beta: Compact visualization for table (for usage in panorama)

### Fixed
- reading the third level in a json array #434
- undefined array key 2 at DataloadService.php#494 #433
- panorama pdf export layout
- aggregate data also without value column

## 5.2.4 - 2025-01-20
### Fixed
- dark mode issues
- align border in filter dialog
- indicate more values (...) in filter dialog
- catch sting column in tables data source
- load only required data source details in sidebar

## 5.2.3 - 2025-01-14
### Added
- KPI widget for Panorama #427

### Fixed
- calculated columns: correct percentage formula in total row
- report copy is not taking over all properties
- empty columns (e.g. manual input) need to be handled as null during database update

## 5.2.2 - 2025-01-05
### Added
- GitHub: personal access token to avoid rate limit

### Fixed
- report not displayed in panorama
- header missing in github report
- handling github rate limit error

## 5.2.1 - 2025-01-03
### Added
- GitHub: report on release assets

### Fixed
- handling of report options
- import data from file
- fix links from integrations to reports

## 5.2.0 - 2024-12-08
### Added
- Integration to Share Review app
- GitHub: report on releases, issues and pull requests

### Changed
- table options: disable locales formatting for content #423
- NC 29 required due to app config dependency

### Fixed
- change chart options
- copy data load not working

## 5.1.0 - 2024-11-26
### Added
- disable single data sources globally #415
- more Panorama layouts

### Changed
- PhpSpreadsheet 3.4.0
- local spreadsheet: connected cells
- header gradient

### Fixed
- wrong info link in data load screen
- own data options not working #413
- table: number formatting and string alignment
- pdf export header

## 5.0.1 - 2024-09-16
### Fixed
- Database migration issue

## 5.0.0 - 2024-09-15
### Added
- AI Assistant - Context Chat integration #403
- Panoramas - multi page dashboards
- data source: Local JSON
- full screen presentation mode

### Changed
- Analytics branding
- Chart.js v4.4.3
- moment.js v2.30.1
- NC30 compatibility
- rework of sharing backend
- no activities for added data anymore
- excel data source: handling of time and % values
- clean URLs without #

### Fixed
- excel data source: remove all-null columns
- code style
- dark mode problems #400
- wrong decimal handling for certain numbers #397
- navigation css
- columns changeable in report type "stored data" #406
- sidebar chart options not applied on immediately after update

## 4.14.0 - 2024-06-20
### Added
- charts: select account- (values in columns) or kpi-model (values in rows) #393
- JSON: allow insecure/self-signed certificate #309
- REUSE compliance

### Changed
- SPDX license and copyright header
- material icons

### Fixed
- Save filter fails for table-only report #392
- missing variable in public shares
- dark theme issues
- "Parameter missing" in Nextcloud Tables data source #387

## 4.13.0 - 2024-04-14
### Added
- copy data loads

### Changed
- DataTables 2.0.3
- Code cleanup and refactoring

### Fixed
- console error when using timestamps for 1-column raw data #384
- css deprecation 
- CSP issues in NC28 with js scripts

## 4.12.0 - 2023-12-11
### Added
- Cron schedule "End of day" and "Start of day" #381

### Changed
- flow event listener for NC28
- css adjustment for NC28
- scss removal (<26)
- min version 26

### Fixed
- missing back button when no data sets exist yet
- Nextcloud Tables name with "-" #380
- js files loaded in an undefined sequence #378

## 4.11.1 - 2023-11-20
### Fixed
- save error for reports without table
- type parsing in report mapper
- report import not creating dataset
- js files loaded in an undefined sequence #378

## 4.11.0 - 2023-10-01
### Added
- Chart: stacked and stacked 100% options #370
- bigger input fields in data source options

### Fixed
- incorrect record count during data loads
- NC Flow - background color
- incorrect API error message #371
- custom colors in doughnut chart #372
- dashboard charts not generating
- csv import remove spaces
- chart generation optimization

## 4.10.0 - 2023-08-22
### Added
- translation integration for reports #358
- add custom columns (incl. text variables) in column picker #359
- list available values for input boxes (e.g. filters) #362
- csv data: select header row #360
- Report: drill down & aggregation also for external data sources #365
- Tables: fixed first column, horizontal scrolling #367
- Tables: save states like table length and sorting #367

### Changed
- DataTables 1.13.6

### Fixed
- 3digit comma values evaluated as 1000s #357
- show errors of external data sources
- error on public pages #363

## 4.9.4 - 2023-06-17
### Fixed
- NC 27 Uncaught (in promise) TypeError: OC.Apps is undefined #356
- Error in journal after upgrade Nextcloud to 24.0.12 #355
- Settings navigation not working

## 4.9.3 - 2023-05-27
### Fixed
- Sharing reports not possible any more #354

## 4.9.2 - 2023-05-26
### Fixed
- Sharing reports not possible any more #354

## 4.9.1 - 2023-05-17
### Fixed
- Whats-new popup

## 4.9.0 - 2023-05-15
### Added
- smart picker integration #343
- sharing of report groups #342
- Allow custom headers in JSON data source #351
- Grouping data source parameters into "more" section for better readability
- cleanup receiving shares when user is deleted

### Fixed
- thresholds of other user in shared report
- URL parsing replace &amp; in CSV data source #348
- unified popups
- wizard ui enhancement

## 4.8.0 - 2023-03-16
### Added
- column picker for data sources #337
- number-only option field for data sources
- import reports directly from computer and not via NC files
- unified popups

### Fixed 
- report import not working #336
- hide export button for folder #335
- error handling when data source type is not available anymore
- automated data deletion not working #339
- cannot change color of data series #338
- chart legend not scrolling
- UI inconsistency (dataset maintenance <> advanced) #340
- new report wizard closing button hidden

## 4.7.2 - 2023-02-13
### Fixed
- php version dependencies (type declaration)

## 4.7.1 - 2023-02-12
### Fixed
- data deletion simulation not counting correct
- share edit setting not saved
- catching external datasource issues
- handling of null columns during loads

## 4.7.0 - 2023-02-10
### Added
- JSON: read array data which is not on the first level #326
- recognize dates in spreadsheet data source #311

### Changed
- removal of jQuery dependencies

### Fixed
- table search box gets hidden #329
- decimal number formatting in table

## 4.6.0 - 2022-12-26
### Added
- Notifications for failed data loads
- Schedule deletion jobs per dataset to clean up old data #316
- Filter variables to use same time format like chart #321

### Changed
- Sidebar UI optimizations
- Optimized share report template

### Fixed
- No update permission when sharing to group #324

## 4.5.2 - 2022-12-xx
### Added
- Notifications for failed data loads
- Schedule deletion jobs per dataset to clean up old data #316

### Changed
- Filter variables to use same time format like chart #321
- Sidebar UI optimizations
- Optimized share report template

### Fixed
- No update permission when sharing to group #324

## 4.5.1 - 2022-11-18
### Fixed
- Missing dataset id in example API call #317
- No data received on JSON #319

## 4.5.0 - 2022-11-05
### Added
- Text variables for API #314

### Changed
- DataTables 1.12.1
- Chart.js v3.9.1
- chartjs-plugin-datalabels v2.1.0
- Simplify "New record" notification maintenance #303

### Fixed
- handle thousand separator comma
- regex datasource wrong html escaping
- issue in dataload: URL parsing replace &amp; #278
- Sharing of groups should not be possible #313
- various NC25 css fixes
- Print layout #302

## 4.4.0 - 2022-09-15
### Added
- Navigation drag & drop #292
- Text variables for thresholds #299
- New threshold notification type: "new record" #297
- NC25 support

### Fixed
- Usernames shown as IDs instead of readable names #286
- Faster report creation #293
- Notification issue for occ dataload #294
- Share Link doesn't include port number #298
- Display series are persistently listed in the legend even if not present #288
- html-grabber not working due to html-escaping

## 4.3.1 - 2022-06-25
### Fixed
- Icons for share users too big #282
- Shared report not shown #283
- wrong image url #284

## 4.3.0 - 2022-06-13
### Added
- new application start page #276
- persist legend selections (hidden/visible) #120
- remove data when user is deleted #280
- Chart.js v3.8
- chartjs-plugin-zoom v1.2.1

### Fixed
- issue when datasets exist without reports #273
- unhandled error in data load #274
- issue in data load: URL parsing replace &amp; #278

## 4.2.1 - 2022-03-27
### Fixed
- Database error during fresh install

## 4.2.0 - 2022-03-26
### Added
- Public API to get plain chart for external website inclusion #259  => [wiki](https://github.com/Rello/analytics/wiki/Sharing) for details

### Fixed
- XSS protection (credit to: Jafar Abo Nada; https://twitter.com/jafar_abo_nada; UpdateLap)
- notification threshold not working
- Quick start in data maintenance #267
- Quick start closure #264

## 4.1.0 - 2022-03-06
### Added
- Dynamic text variables for filter #186 => [wiki](https://github.com/Rello/analytics/wiki/Filter,-chart-options-&-drilldown#filter) for details
- Zoom in charts #246
- Analysis functions (beta): Aggregate / disaggregate values #258
- JSON data source: POST body; reading arrays #233 => [wiki](https://github.com/Rello/analytics/wiki/Datasource:-JSON) for details

### Changed
- Cancel report load when another report is selected #249
- Chart.js v3.7

### Fixed
- l10n: Untranslated messages #255
- l10n: Text strings in demo #254
- l10n: First Run Wizard #253
- open report from url #248

## 4.0.3 - 2022-01-21
### Fixed
- file picker not working #239
- Fix donut chart selection in wizard #242 @[connium](https://github.com/connium)
- Cannot set "can navigate" for other than the very first user in the list #238
- Datasource Undefined array key \"user_id\" #240
- Make dataload faster #236

## 4.0.2 - 2021-12-03
### Fixed
- Search error #234

## 4.0.1 - 2021-11-20
### Fixed
- php7.3 incompatibility #209
- text variable issue
- No default text in dropdown #226
- No text string to translate for "copy" #228
- Color of closure icon #225
- Filter does not work on the graph shared by link #224
- ru translations @[AleksovAnry](https://github.com/AleksovAnry)
- make wizard text selectable
- Data maintenance in advanced mode

## 4.0.0 - 2021-11-15
### Added
- Multiple reports per dataset #193
- GET/POST for json datasource
- Error texts for datasources #196
- "New report" & "New Dataset" Wizard #197
- HU translation #199
- enable Transifex #202

### Changed
- Dashboard Size/Format of displayed numbers #187
- Chart.js 3.6
- Data with only day/month #184

### Fixed
- Navigation layout issue #190
- Ads a 0 in front of 2 digit month #191
- Report shared by link no chart is displayed #192
- Chart axis assignment not working #189

## 3.6.0 - 2021-07-28

### Added
- Report: text variables(e.g. %lastUpdate%) [#145](https://github.com/rello/analytics/issues/145)
- Charts: customize colors #119
- Charts: datalabels in doughnuts
- automatic refresh of report #182
- Enable receiver of share to unshare [#171](https://github.com/rello/analytics/issues/171)
- sorting of external/unstructured data [#175](https://github.com/rello/analytics/issues/175)
- various loading indicators #157

### Changed

- Chart.js 3.5
- Update ru language @[sibergad](https://github.com/sibergad)
- Trend only for visible data series [#172](https://github.com/rello/analytics/issues/172)
- Dashboard subheader #180
- move to \Psr\Log\LoggerInterface

### Fixed
- DatasetService removes first favorite #185
- dataset options not merged [#178](https://github.com/rello/analytics/issues/178)
- dataset options not merged on dashboard [#179](https://github.com/rello/analytics/issues/179)

## 3.5.1 - 2021-05-22

### Fixed

- threshold colors wrong in dashboard [#159](https://github.com/rello/analytics/issues/159)
- Issues with bulk data upload [#136](https://github.com/rello/analytics/issues/136)
- Database issue on NC21 installation [#113](https://github.com/rello/analytics/issues/113)
- ru translations @[AleksovAnry](https://github.com/AleksovAnry)

## 3.5.0 - 2021-05-18

### Added

- UI cleanups [#138](https://github.com/rello/analytics/issues/138)
- Analysis functions: trend [#144](https://github.com/rello/analytics/issues/144)
- Report: Save logic also for chart options [#123](https://github.com/rello/analytics/issues/123)
- Report: Same filter logic for all data sources [#139](https://github.com/rello/analytics/issues/139)
- Report: Download chart as image [#143](https://github.com/rello/analytics/issues/143)
- Datasource: overwrite column with custom text [#131](https://github.com/rello/analytics/issues/131)
- REST API V3: get report list, details & data [#151](https://github.com/Rello/analytics/pull/151)
  @[ochorocho](https://github.com/ochorocho)

### Changed
- Migration to Chart.js V.3 [#140](https://github.com/rello/analytics/issues/140)
- Update ru language @[sibergad](https://github.com/sibergad) @[AleksovAnry](https://github.com/AleksovAnry)
- New key in l10n [#129](https://github.com/rello/analytics/issues/129)

### Fixed
- workflow not working
- Report: handle spaces in filters
- Issues with bulk data upload [#136](https://github.com/rello/analytics/issues/136)
- occ command error [#130](https://github.com/rello/analytics/issues/130)
- Error when sharing xlsx report [#133](https://github.com/rello/analytics/issues/133)
- handle db migration issues [#148](https://github.com/rello/analytics/issues/148)
- document from group folder not working [#146](https://github.com/rello/analytics/issues/146)

## 3.4.1 - 2021-03-14

### Fixed

- First start wizard showing every time #132

## 3.4.0 - 2021-03-13

### Added

- Datasource: Spreadsheet (xls, xlsx, ods) [#115](https://github.com/rello/analytics/issues/115)

### Changed
- Displayed date & time in UTC [#54](https://github.com/rello/analytics/issues/54)
- Improve robustness of data load (empty data) [#112](https://github.com/rello/analytics/issues/112)
- Usability when creating new reports
- UI improvements
- Share link to clipboard and not new window
- Filter usability enhancements [#122](https://github.com/rello/analytics/issues/122)

### Fixed
- Sharing link not working [#121](https://github.com/rello/analytics/issues/121)
- "Limit to groups" not working [#73](https://github.com/rello/analytics/issues/73)
- Dashboard icon missing
- Float numbers in graph tooltips [#117](https://github.com/rello/analytics/issues/117)
- High CPU load during dataloads [#118](https://github.com/rello/analytics/issues/118)
- sharing "can modify" does not show the current status. [#125](https://github.com/rello/analytics/issues/125)

## 3.3.3 - 2021-02-24

### Fixed

- Database issue on NC21 installation [#113](https://github.com/rello/analytics/issues/113)

## 3.3.2 - 2021-02-17

### Fixed

- Dataload issue with "External file" [#110](https://github.com/rello/analytics/issues/110)

## 3.3.0 - 2021-02-13
### Added
- First Start Wizard [#103](https://github.com/rello/analytics/issues/103)
- Export / import reports (incl data) [#100](https://github.com/rello/analytics/issues/100)
- Parameter to skip header rows in csv and file datasource [#97](https://github.com/rello/analytics/issues/97)
- Allow multiple paths in one JSON load [wiki](https://github.com/Rello/analytics/wiki/Datasource:-JSON)
- Favorite also for shared reports [#107](https://github.com/rello/analytics/issues/107)
- Various UI cleanups and performance enhancements

### Fixed
- SQL error for shared reports [#98](https://github.com/rello/analytics/issues/98)
- Datasource options field in DB too short [#78](https://github.com/rello/analytics/issues/78)
- JSON source not adding timestamp [#106](https://github.com/rello/analytics/issues/106)
- Error in occ- and scheduled load [#109](https://github.com/rello/analytics/issues/109)

## 3.2.0 - 2021-01-02
### Added
- Allow filter-permissions on shared reports [#77](https://github.com/rello/analytics/issues/77)
- NC21
- delete option in report menu

### Changed
- Filter Changed are not persisted automatically [#94](https://github.com/rello/analytics/issues/94)
- Disable dataload for non-internal reports [#74](https://github.com/rello/analytics/issues/74)
- more flexible clipboard import
- don´t load dashboard when accessing report directly

### Fixed
- Favorites dashboard not showing in app startscreen
- Missing language keys [#86](https://github.com/rello/analytics/issues/86)
  @[AleksovAnry](https://github.com/AleksovAnry)
- fr translations [#92](https://github.com/rello/analytics/issues/92)
  @[simmstein](https://github.com/simmstein)
- wording corrections
- shared reports showing multiple times
- image path for alternative app folder
- Advanced: Dataload tab does not load [#79](https://github.com/rello/analytics/issues/79)

## 3.1.0 - 2020-12-02
### Added
- event to register external datasources [#71](https://github.com/rello/analytics/issues/71)
- better datasource config using dropdowns

### Fixed
- share token not generated
- Chart: tooltips not showing
- an error occurred while using NC search [#70](https://github.com/rello/analytics/issues/70)
- database issue for shared reports [#69](https://github.com/rello/analytics/issues/69)
- dashboard error when widget not enabled

## 3.0.0 - 2020-10-01
### Added
- NC20 
- NC20 Dashboard Widget [#61](https://github.com/rello/analytics/issues/61)
- NC20 Search integration [#66](https://github.com/rello/analytics/issues/66)
- Sharing: user + groups [#60](https://github.com/rello/analytics/issues/60)
- API: use display names for upload [#58](https://github.com/rello/analytics/issues/58)
- API: accepting arrays [#55](https://github.com/rello/analytics/issues/55)
- API: delete data [#56](https://github.com/rello/analytics/issues/56)
- Report: mark reports as favorite [#63](https://github.com/rello/analytics/issues/63)
- translation: ru, ru_RU @[AleksovAnry](https://github.com/AleksovAnry)
- translations: fr [#67](https://github.com/rello/analytics/issues/67) @[simmstein](https://github.com/simmstein)
- headers for RegEx datasource @[AleksovAnry](https://github.com/AleksovAnry)
- Dataload: Purge Dataset [#47](https://github.com/rello/analytics/issues/47)

### Changed
- Enhanced datamodel [#59](https://github.com/rello/analytics/issues/59)
- new app icon

### Fixed
- Floating point numbers rounded off in Rest API calls [#57](https://github.com/rello/analytics/issues/57)

## 2.5.0 - 2020-10-01
### Added
- Sharing: user + groups [#60](https://github.com/rello/analytics/issues/60)
- API: use display names for upload [#58](https://github.com/rello/analytics/issues/58)
- API: accepting arrays [#55](https://github.com/rello/analytics/issues/55)
- API: delete data [#56](https://github.com/rello/analytics/issues/56)
- Report: mark reports as favorite [#63](https://github.com/rello/analytics/issues/63)
- translation: ru, ru_RU @[AleksovAnry](https://github.com/AleksovAnry)
- translation: fr [#67](https://github.com/rello/analytics/issues/67) @[simmstein](https://github.com/simmstein)
- headers for RegEx datasource @[AleksovAnry](https://github.com/AleksovAnry)
- Dataload: Purge Dataset [#47](https://github.com/rello/analytics/issues/47)

### Changed
- Enhanced datamodel [#59](https://github.com/rello/analytics/issues/59)
- new app icon

### Fixed
- Floating point numbers rounded off in Rest API calls [#57](https://github.com/rello/analytics/issues/57)

## 2.4.1 - 2020-07-10
### Fixed
- DB index too long

## 2.4.0 - 2020-07-09
### Added
- WhatsNew popup [#43](https://github.com/rello/analytics/issues/43)
- Chart: customisation per data-series [#44](https://github.com/rello/analytics/issues/44)
- Chart: combined charts [#44](https://github.com/rello/analytics/issues/44)
- Chart: secondary axis [#36](https://github.com/rello/analytics/issues/36)
- Report: persist filters [#36](https://github.com/rello/analytics/issues/36)

### Changed
- migration to QueryBuilder
- migration from database.xml to /Migration
- cleanup notification messages

## 2.3.1 - 2020-05-07
### Fixed
- various css improvements

## 2.3.0 - 2020-05-06
### Added
- Enable filters in reports [#41](https://github.com/rello/analytics/issues/41)

### Changed
- avoid multiple notifications for same threshold by replacing old ones
- shorten app name to 'Analytics'

### Fixed
- Thresholds not working in table [#39](https://github.com/rello/analytics/issues/39)
- Thresholds not accepting commas

## 2.2.3 - 2020-04-27
### Fixed
- appstore certificate issue

## 2.2.2 - 2020-04-27
### Fixed
- appstore certificate issue

## 2.2.1 - 2020-04-12
### Fixed
- advanced settings not showing

### Added
- NC19

## 2.2.0 - 2020-04-05
### Added
- chart type: doughnut
- advanced chart options [#30](https://github.com/rello/analytics/issues/30)
- print report layout [#34](https://github.com/rello/analytics/issues/34)

### Fixed
- handle German date format in input form
- regex not working - options field too short [#31](https://github.com/rello/analytics/issues/31)
- frontend doesn't respect the users timezone [#17](https://github.com/rello/analytics/issues/17)
- donate button [#35](https://github.com/rello/analytics/issues/35)

## 2.1.1 - 2020-03-12
### Fixed
- shorten notification text to fit iOS push banner
- double category labels [#28](https://github.com/rello/analytics/issues/28)
- column mismatch in dataload for git datasource
- data deletion simulation display bug

## 2.1.0 - 2020-03-11
### Added
- Datasource: JSON [#21](https://github.com/rello/analytics/issues/21) (e.g. [NC monitoring](https://github.com/Rello/analytics/wiki/Datasource:-JSON))
- occ command for executing dataloads [#16](https://github.com/rello/analytics/issues/16)
- Data deletion with wildcards
- Compatible with dark theme [#11](https://github.com/rello/analytics/issues/11)

### Changed
- Exchange Highcharts with Charts.js [#23](https://github.com/rello/analytics/issues/23)

### Fixed
- Removed incorrect error logs in API
- Notification parsed subject

## 2.0.0 - 2020-01-17
### Added
- NC 18 Flow integration [#10](https://github.com/rello/analytics/issues/10)
- Enhanced dataloads with scheduling [#13](https://github.com/rello/analytics/issues/13)
- Advanced configuration page for more options than sidebar [#12](https://github.com/rello/analytics/issues/12)
- Datasource: website grabber [#14](https://github.com/rello/analytics/issues/14)
- Thresholds for all datasource types (notifications just for database)
- Compatibility dark mode [#11](https://github.com/rello/analytics/issues/11)
- [Wiki](https://github.com/Rello/analytics/wiki)

### Changed
- link report in activity message
- redesign of backend (controllers; mappers)

### Fixed
- XSS risk in innerHTML

### Removed
- NC16

## 1.2.2 - 2019-12-15
### Fixed
- Notification missing setParsedSubject

## 1.2.1 - 2019-12-15
### Fixed
- Activity not always reported
- Notification pushed to wrong user
- Thresholds not read for external report types [#9](https://github.com/rello/analytics/issues/9)
- Notifications icon path

## 1.2.0 - 2019-12-14
### Added
- Thresholds: NC Notification and color coding [#5](https://github.com/rello/analytics/issues/5)

## 1.1.0 - 2019-12-05
### Added
- 'de' language files
- currency/unit formatting in datatable column
- CSV import format validation [#7](https://github.com/rello/analytics/issues/7)
- Assets blocked by uBlock origin [#8](https://github.com/rello/analytics/issues/8)
- favicon
- direct url to report
- chart type: area stacked

## 1.0.0 - 2019-12-01
### Added
- Initial version of Data Analytics
