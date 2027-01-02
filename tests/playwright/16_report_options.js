/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');
const {createReportFixture, closeScenario} = require('./fixtures/reports');
const {launchBrowser} = require('./browser');
const {
  buildScenarioConfig,
  buildUniqueName,
  saveAndReloadReport,
  ensureAnalyticsLoaded,
  attachPageIssueListeners,
  createCapture,
  openReportBasicSettings,
  fillRequired,
} = require('./common');

const config = buildScenarioConfig('16');
const reportName = buildUniqueName('Playwright Report Options');
const chartOptions = '{"scales": {"x": {"time": {"unit" : "month"}}}}';
const dataOptions = '{"0": {"type":"line"}}';

async function openVisualizationSettings(page) {
  await openReportBasicSettings(page, reportName);
  // The sidebar template appears before the metadata and section handlers are ready.
  await page.locator('#sidebarReportSubheader + button').waitFor();
  const editor = page.locator('#sidebarReportChartOptions');
  if (!await editor.isVisible()) {
    await page.locator('#reportVisualizationSectionHeaderH3').click();
    await editor.waitFor({state: 'visible'});
  }
}

async function updateAndReload(page, reportId) {
  const [response] = await Promise.all([
    page.waitForResponse(r => r.request().method() === 'PUT'
      && r.url().endsWith('/apps/analytics/report/' + reportId)),
    page.locator('#sidebarReportUpdateButton').click(),
  ]);
  assert.equal(response.status(), 200);
  assert.equal(await response.json(), true);
  await saveAndReloadReport(page, reportName, {clickSave: false});
  await page.waitForFunction(id => Number(OCA.Analytics.currentReportData?.options?.id) === id
    && !OCA.Analytics.currentXhrRequest, reportId);
}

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

    const {reportId} = await createReportFixture(page, reportName, {seed: true});
    await openVisualizationSettings(page);
    const chart = page.locator('#sidebarReportChartOptions');
    const data = page.locator('#sidebarReportDataOptions');
    const visualization = page.locator('#sidebarReportVisualization');

    steps.push('insert a subheader variable at the selection and preserve the report name');
    const subheader = page.locator('#sidebarReportSubheader');
    await subheader.fill('As of DATE (local)');
    await subheader.evaluate(input => input.setSelectionRange(6, 10));
    await page.locator('#sidebarReportName + button').click();
    await page.locator('#sidebarReportSubheader + button').click();
    assert.equal(await page.locator('.analyticsVariables:visible').count(), 1);
    await capture('sidebar_variables');
    await page.locator('.analyticsVariables:visible').getByText('%currentDate%', {exact: true}).click();
    assert.equal(await subheader.inputValue(), 'As of %currentDate% (local)');
    assert.equal(await subheader.evaluate(input => input === document.activeElement && input.selectionStart), 19);

    steps.push('persist custom chart and data options');
    await fillRequired(page, '#sidebarReportChartOptions', chartOptions, 'sidebar report chart options');
    await fillRequired(page, '#sidebarReportDataOptions', dataOptions, 'sidebar report data options');
    await updateAndReload(page, reportId);
    await openVisualizationSettings(page);
    assert.equal(await subheader.inputValue(), 'As of %currentDate% (local)');
    assert.equal(await page.locator('#sidebarReportName').inputValue(), reportName);
    assert.deepEqual(JSON.parse(await chart.inputValue()), JSON.parse(chartOptions));
    assert.deepEqual(JSON.parse(await data.inputValue()), JSON.parse(dataOptions));

    steps.push('reject invalid chart options before writing');
    const writes = [];
    page.on('request', request => {
      if (request.method() === 'PUT' && request.url().endsWith('/apps/analytics/report/' + reportId)) {
        writes.push(request.url());
      }
    });
    await chart.fill('{');
    await page.locator('#sidebarReportUpdateButton').click();
    await page.getByText('Incorrect chart options', {exact: true}).waitFor();
    assert.deepEqual(writes, []);
    assert.deepEqual(JSON.parse(await data.inputValue()), JSON.parse(dataOptions));

    steps.push('clear both custom settings and check the reloaded sidebar');
    await chart.fill('');
    await data.fill('');
    await updateAndReload(page, reportId);
    assert.equal(writes.length, 1);
    await openVisualizationSettings(page);
    assert.equal(await chart.inputValue(), '');
    assert.equal(await data.inputValue(), '');

    steps.push('switch visualization to table only');
    await visualization.selectOption({label: 'Table'});
    await updateAndReload(page, reportId);
    await page.locator('#tableContainer').waitFor({state: 'visible'});
    assert.equal(await page.locator('#chartContainer').isVisible(), false);

    steps.push('restore chart and table visualization');
    await openVisualizationSettings(page);
    assert.equal(await visualization.inputValue(), 'table');
    await visualization.selectOption({label: 'Chart & Table'});
    await updateAndReload(page, reportId);
    await page.locator('#tableContainer').waitFor({state: 'visible'});
    await page.locator('#chartContainer').waitFor({state: 'visible'});

    await capture('report_options');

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
