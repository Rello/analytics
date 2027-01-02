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
  clickFirst,
  addReportDataRow,
  openReportDataTab,
  ensureAnalyticsLoaded,
  attachPageIssueListeners,
  createCapture,
  saveAndReloadReport,
  fillRequired,
} = require('./common');

const config = buildScenarioConfig('14');
const reportName = buildUniqueName('Playwright Sidebar Data');

const seededRows = [
  ['Dimension 1', 'Dimension 2', 1.1],
  ['Dimension 11', 'Threshold Test', 2],
  ['Year format check', '2024', 2024],
  ['Locale format check', '1234567', 1],
  ['komma, string', '123', 1],
  ['Top N', 'Dimension 2', 5],
];

async function assertRows(page, expected) {
  await page.waitForFunction(count => document.querySelectorAll('#tableContainer tbody tr').length === count,
    expected.length, {timeout: 15000});
  const data = await page.evaluate(() => OCA.Analytics.currentReportData.data);
  const byName = (a, b) => a[0].localeCompare(b[0]);
  assert.deepEqual(data.map(([first, second, value]) => [first, String(second), Number(value)]).sort(byName),
    [...expected].sort(byName));
}

async function previewDelete(page) {
  const [preview] = await Promise.all([
    page.waitForResponse(response => response.request().method() === 'POST'
      && response.url().endsWith('/apps/analytics/data/deleteDataSimulate')),
    clickFirst(page, ['#deleteDataButton'], 'delete data button'),
  ]);
  assert.equal(preview.status(), 200);
  assert.equal(Number((await preview.json()).delete.count), 1);
  await page.locator('#analyticsDialogHeader').waitFor({state: 'visible'});
  assert.equal((await page.locator('#analyticsDialogHeader').innerText()).trim(), 'Delete data');
  assert.match(await page.locator('#analyticsDialogContent').innerText(), /Records to be deleted:\s*1\s*$/);
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'analyticsDialogBtnGo');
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

    const {reportId} = await createReportFixture(page, reportName, {seed: false});
    await openReportDataTab(page, reportName);

    steps.push('insert a dimension variable without changing the measure');
    await page.locator('#DataDimension1 + button').click();
    const variables = page.locator('.analyticsVariables:visible');
    assert.equal(await variables.getByText('%owner%').count(), 0);
    await variables.getByText('%now%', {exact: true}).click();
    assert.equal(await page.locator('#DataDimension1').inputValue(), '%now%');
    assert.equal(await page.locator('#DataValue').inputValue(), '');

    steps.push('insert sidebar data rows');
    for (const [dimension1, dimension2, value] of seededRows) {
      await addReportDataRow(page, dimension1, dimension2, String(value));
    }

    steps.push('verify inserted data in table');
    await assertRows(page, seededRows);
    const rows = page.locator('#tableContainer tbody tr');
    const rowTexts = await rows.evaluateAll((nodes) =>
      nodes.map((node) => node.innerText.replace(/\s+/g, ' ').trim())
    );
    if (!rowTexts.some((text) => text.includes('Dimension 1') && text.includes('Dimension 2') && /(1,1|1\.1)\b/.test(text))) {
      throw new Error(`Inserted base row not found in table: ${JSON.stringify(rowTexts)}`);
    }
    if (!rowTexts.some((text) => text.includes('Year format check') && text.includes('2024') && /(2\.024|2,024)\b/.test(text))) {
      throw new Error(`Formatted year row not found in table: ${JSON.stringify(rowTexts)}`);
    }

    steps.push('cancel deletion and verify that no request or data change occurred');
    const deletes = [];
    page.on('request', request => {
      if (request.method() === 'DELETE' && request.url().includes('/apps/analytics/data/')) {
        deletes.push(request.url());
      }
    });
    await fillRequired(page, '#DataDimension1', '*', 'delete dimension 1');
    await fillRequired(page, '#DataDimension2', '2024', 'delete dimension 2');
    await fillRequired(page, '#DataValue', '*', 'delete value');
    await previewDelete(page);
    await page.locator('#analyticsDialogBtnCancel').click();
    await page.locator('#analyticsDialogContainer').waitFor({state: 'detached'});
    await assertRows(page, seededRows);
    await previewDelete(page);
    assert.deepEqual(deletes, []);

    steps.push('confirm with Enter and verify the five untouched rows after reload');
    const [deletionResponse] = await Promise.all([
      page.waitForResponse(response => response.request().method() === 'DELETE'
        && response.url().endsWith('/apps/analytics/data/' + reportId)),
      page.keyboard.press('Enter'),
    ]);
    assert.equal(deletionResponse.status(), 200);
    assert.equal((await deletionResponse.json()).delete, true);
    const remaining = seededRows.filter(row => row[1] !== '2024');
    await assertRows(page, remaining);
    await saveAndReloadReport(page, reportName, {clickSave: false});
    await assertRows(page, remaining);
    assert.deepEqual(deletes, [deletionResponse.url()]);
    assert.equal(await rows.filter({hasText: 'Year format check'}).count(), 0);

    await capture('data_added');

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
