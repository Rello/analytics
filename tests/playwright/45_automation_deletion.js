/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');
const {launchBrowser} = require('./browser');
const { closeScenario, createReportFixture, fixtureApi } = require('./fixtures/reports');
const {
  assertSimulationData,
  attachPageIssueListeners,
  buildScenarioConfig,
  buildUniqueName,
  clickFirst,
  closeAnalyticsDialog,
  createCapture,
  createDataloadEntry,
  deleteCurrentDataloadEntry,
  ensureAnalyticsLoaded,
  fillRequired,
  openReportAutomationTab,
  waitForToastAndDismiss,
} = require('./common');

const config = buildScenarioConfig('45');
const reportName = buildUniqueName('Playwright Regression', process.env.REPORT_NAME);
const dataloadName = 'Test Deletion';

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

    steps.push('prepare stored dataset report');
    const {reportId, datasetId} = await createReportFixture(page, reportName, {seed: true});
    const readRows = async () => (await fixtureApi(page, 'data/' + reportId)).data;
    const readJobs = async () => (await fixtureApi(page, 'dataload?datasetId=' + datasetId)).dataloads;
    const initialData = await readRows();
    assert.equal(initialData.length, 4);
    const survivors = initialData.filter(row => row[1] !== 'Dimension 2');
    assert.equal(survivors.length, 2);
    assert.deepEqual(await readJobs(), []);

    steps.push('open automation tab');
    await openReportAutomationTab(page, reportName, {reportId, datasetId});

    await page.locator('#tabHeaderDataset').click();
    await page.locator('#sidebarDatasetStatusRecords:not(:empty)').waitFor();
    assert.equal(await page.locator('#datasetTitle').textContent(), await page.locator('#sidebarDatasetName').inputValue());
    await capture('dataset_settings');
    await page.locator('#tabHeaderData').click();
    await page.locator('#DataDimension1').waitFor();
    await capture('dataset_data');
    await page.locator('#tabHeaderDataload').click();
    assert.equal(await page.locator('#newAutomation').getAttribute('aria-expanded'), 'true');
    await page.locator('#newAutomation').click();
    assert.equal(await page.locator('#dataloadCreate').isHidden(), true);
    steps.push('create deletion automation');
    const dataloadId = String(await createDataloadEntry(page, {deletion: true}));
    const automationTab = page.locator('#tabHeaderDataload');
    assert.equal(await automationTab.getAttribute('aria-selected'), 'true');
    assert.equal(await automationTab.evaluate(tab => tab.tabIndex), 0);
    await fillRequired(page, '#dataloadName', dataloadName, 'deletion name');
    await page.locator('#filterDimension').first().selectOption({ value: 'dimension2' });
    await page.locator('#filterOption').selectOption({value: 'EQ'});
    await page.locator('#filterValue + button').click();
    await page.locator('.analyticsVariables:visible').getByText('%last month%', {exact: true}).click();
    assert.equal(await page.locator('#filterValue').inputValue(), '%last month%');
    assert.equal(await page.locator('#filterOption').inputValue(), 'EQ');
    await fillRequired(page, '#filterValue', 'Dimension 2', 'deletion filter value');
    await clickFirst(page, ['#dataloadUpdateButton'], 'update deletion');
    await waitForToastAndDismiss(page);
    const saved = await readJobs();
    assert.equal(saved.length, 1);
    assert.equal(String(saved[0].id), dataloadId);
    assert.equal(saved[0].name, dataloadName);
    const {filterDimension, filterOption, filterValue} = JSON.parse(saved[0].option);
    assert.deepEqual({filterDimension, filterOption, filterValue}, {
      filterDimension: 'dimension2', filterOption: 'EQ', filterValue: 'Dimension 2',
    });

    steps.push('reject an obsolete deletion filter and preserve the saved job');
    const request = await page.evaluate(() => ({
      url: new URL(OC.generateUrl('apps/analytics/dataload/') + document.getElementById('dataloadDetail').dataset.dataloadId, location.href).href,
      headers: Object.fromEntries(OCA.Analytics.headers()),
    }));
    const rejected = await page.request.put(request.url, {
      headers: request.headers,
      data: {
        name: 'Rejected change',
        schedule: '',
        option: JSON.stringify({filterDimension: 'obsolete', filterOption: 'EQ', filterValue: 'Dimension 2'}),
      },
    });
    assert.equal(rejected.status(), 400);
    assert.match((await rejected.json()).error, /deletion filter/);
    assert.deepEqual(await readJobs(), saved);
    assert.deepEqual(await readRows(), initialData);

    steps.push('execute deletion simulation');
    await clickFirst(page, ['.dataloadItem:has([aria-expanded=true]) .dataloadTest'], 'execute deletion');
    await assertSimulationData(page, JSON.stringify({ count: 2 }, null, 2));

    await capture('automation_deletion');

    await closeAnalyticsDialog(page);
    assert.deepEqual(await readRows(), initialData, 'Simulation must not mutate rows');

    steps.push('execute the saved filter and preserve unrelated rows');
    assert.equal(await page.locator('#dataloadDetail').getAttribute('data-dataload-id'), dataloadId);
    await page.locator('.dataloadToggle').click();
    await capture('automation_list');
    await page.setViewportSize({width: 375, height: 812});
    await page.locator('.dataloadToggle').click();
    assert.equal(await page.locator('#filterDimension').inputValue(), 'dimension2');
    assert.equal(await page.locator('#filterValue').inputValue(), 'Dimension 2');
    assert.equal(await page.locator('#mobileNavigationToggle').isVisible(), true);
    await capture('mobile_editor');
    const panel = page.locator('#analytics-content-dataset');
    assert.equal(await panel.evaluate(el => el.scrollWidth <= el.clientWidth), true);
    await page.locator('.dataloadToggle').click();
    await page.setViewportSize(config.viewport);
    await page.locator('.dataloadRun').click();
    await page.locator('#analyticsDialogBtnCancel').click();
    assert.deepEqual(await readRows(), initialData, 'Cancel must leave the dataset unchanged');
    steps.push('reject a stale confirmation when another editor changes the deletion filter');
    await page.locator('.dataloadRun').click();
    await fixtureApi(page, 'dataload/' + dataloadId, 'PUT', {
      name: dataloadName, schedule: '', option: JSON.stringify({filterDimension, filterOption, filterValue: 'Threshold Test'}),
    });
    const [stale] = await Promise.all([
      page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/dataload/execute')),
      page.locator('#analyticsDialogBtnGo').click(),
    ]);
    assert.equal(stale.request().postDataJSON().revision, saved[0].revision);
    assert.equal((await stale.json()).error, 1);
    assert.deepEqual(await readRows(), initialData);
    await fixtureApi(page, 'dataload/' + dataloadId, 'PUT', {
      name: dataloadName, schedule: '', option: saved[0].option,
    });
    await automationTab.click();
    await page.locator('.dataloadRun').click();
    const [execution] = await Promise.all([
      page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/dataload/execute')),
      page.locator('#analyticsDialogBtnGo').click(),
    ]);
    assert.equal(execution.status(), 200);
    assert.equal(String(execution.request().postDataJSON().dataloadId), dataloadId);
    assert.deepEqual(await execution.json(), {insert: 0, update: 0, delete: 2, error: 0});
    assert.deepEqual(await readRows(), survivors);

    steps.push('cleanup deletion automation');
    await page.locator('.dataloadToggle').click();
    await deleteCurrentDataloadEntry(page, datasetId, dataloadId);
    assert.equal(await automationTab.getAttribute('aria-selected'), 'true');
    assert.equal(await automationTab.evaluate(tab => tab.tabIndex), 0);
    assert.deepEqual(await readJobs(), []);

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
