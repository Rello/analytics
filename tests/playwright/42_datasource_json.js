/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const {closeScenario} = require('./fixtures/reports');
const {createExternalDataload} = require('./fixtures/externalDataload');
const {launchBrowser} = require('./browser');
const {
  assertSimulationData,
  attachPageIssueListeners,
  buildScenarioConfig,
  buildUniqueName,
  clickFirst,
  closePreviewDialog,
  createCapture,
  ensureAnalyticsLoaded,
  fillRequired,
  waitForToastAndDismiss,
} = require('./common');

const config = buildScenarioConfig('42');
const reportName = buildUniqueName('Playwright Regression', process.env.REPORT_NAME);
const dataloadName = 'json';

(async () => {
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: config.viewport });
  const issues = [];
  const steps = [];
  const capture = createCapture(page, config);

  attachPageIssueListeners(page, issues);

  try {
    steps.push('open analytics');
    await ensureAnalyticsLoaded(page, config);

    steps.push('preserve mixed External JSON table values during date formatting');
    const formattedRows = await page.evaluate(() => OCA.Analytics.Visualization.formatDates([
      ['Cohere: North Mini Code (free)', '256000', '0', '0', 'cohere/north-mini-code:free'],
      ['2025-04-14T00:00:00Z', '512000', '0.000000019', '0.00000003', 'dots-studio/dots-3-note-preview:free'],
    ]));
    if (formattedRows[0].join('|') !== 'Cohere: North Mini Code (free)|256000|0|0|cohere/north-mini-code:free'
      || formattedRows[1][4] !== 'dots-studio/dots-3-note-preview:free'
      || !/^2025-04-14 /.test(formattedRows[1][0])) {
      throw new Error(`External JSON values changed during date formatting: ${JSON.stringify(formattedRows)}`);
    }

    steps.push('create json dataload on a new dataset');
    const deleteCreatedDataload = await createExternalDataload(page, reportName, 'External: JSON');
    await fillRequired(page, '#dataloadName', dataloadName, 'dataload name');
    await fillRequired(page, '#url', 'https://raw.githubusercontent.com/Rello/analytics/7524e54cce8d64e60a609a86275a5af892269f32/sample_data/sample_json.json', 'json url');
    await fillRequired(page, '#path', 'json testdata', 'json path');
    await page.locator('#dataloadDetail > .datasetFields #delete').waitFor();
    await capture('automation_fields');
    await page.locator('#dataloadDetail summary').click();
    await page.locator('#dataloadMore #dataloadCopyButton').waitFor();
    await capture('automation_options');
    await page.locator('#timestamp').first().waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('#timestamp').first().selectOption({ value: 'false' });
    await clickFirst(page, ['#dataloadUpdateButton'], 'update dataload');
    await waitForToastAndDismiss(page);

    steps.push('execute json dataload simulation');
    await clickFirst(page, ['.dataloadItem:has([aria-expanded=true]) .dataloadTest'], 'execute dataload');
    await assertSimulationData(page, JSON.stringify([
      ['json testdata', 'test 99', 99],
      ['json testdata', 'test 88', 88],
      ['json testdata', 'test 77', 77],
    ], null, 2));

    await capture('datasource_json');

    await closePreviewDialog(page);

    steps.push('cleanup json dataload');
    await deleteCreatedDataload();

    const result = {
      scriptId: config.scriptId,
      status: issues.length ? 'FAIL' : 'PASS',
      baseUrl: config.baseUrl,
      finalUrl: page.url(),
      reportName,
      steps,
      issues,
    };
    console.log(JSON.stringify(result, null, 2));
    if (result.status !== 'PASS') {
      process.exitCode = 1;
    }
  } catch (error) {
    const result = {
      scriptId: config.scriptId,
      status: 'FAIL',
      baseUrl: config.baseUrl,
      finalUrl: page.url(),
      reportName,
      steps,
      issues: issues.concat([`fatal:${error.message}`]),
    };
    await capture('failure_state').catch(() => {});
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = 1;
  } finally {
    await closeScenario(page, browser);
  }
})();
