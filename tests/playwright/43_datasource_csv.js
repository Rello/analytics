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
  closeAnalyticsDialog,
  createCapture,
  ensureAnalyticsLoaded,
  fillRequired,
  waitForToastAndDismiss,
} = require('./common');

const config = buildScenarioConfig('43');
const reportName = buildUniqueName('Playwright Regression', process.env.REPORT_NAME);
const dataloadName = 'csv';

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

    steps.push('create csv dataload on a new dataset');
    const deleteCreatedDataload = await createExternalDataload(page, reportName, 'External: CSV');
    await fillRequired(page, '#dataloadName', dataloadName, 'dataload name');
    await fillRequired(page, '#link, #url', 'https://raw.githubusercontent.com/Rello/analytics/7524e54cce8d64e60a609a86275a5af892269f32/sample_data/sample1.csv', 'csv link');
    await fillRequired(page, '#columns', '1,3', 'csv columns');
    await fillRequired(page, '#offset', '59', 'csv offset');
    await clickFirst(page, ['#dataloadUpdateButton'], 'update dataload');
    await waitForToastAndDismiss(page);

    steps.push('execute csv dataload simulation');
    await clickFirst(page, ['.dataloadItem:has([aria-expanded=true]) .dataloadTest'], 'execute dataload');
    await assertSimulationData(page, JSON.stringify([
      ['Germany', 83073100],
    ], null, 2));

    await capture('datasource_csv');

    await closeAnalyticsDialog(page);

    steps.push('cleanup csv dataload');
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
