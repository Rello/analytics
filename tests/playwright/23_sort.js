/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const {closeScenario} = require('./fixtures/reports');
const {launchBrowser} = require('./browser');
const {
  buildScenarioConfig,
  buildUniqueName,
  ensureAnalyticsLoaded,
  attachPageIssueListeners,
  createCapture,
  ensureStoredReportWithDefaultData,
  openOptionsMenuItem,
  saveAndReloadReport,
} = require('./common');

const config = buildScenarioConfig('23');
const reportName = buildUniqueName('Playwright Regression', process.env.REPORT_NAME);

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

    steps.push('open seeded report');
    const seedState = await ensureStoredReportWithDefaultData(page, reportName, 'Sort regression');
    steps.push(`report ${seedState}`);

    if (await page.locator('#optionsMenuSort').count()) {
      throw new Error('The redundant Sort order menu entry is still present');
    }

    steps.push('sort by value descending');
    await openOptionsMenuItem(page, 'optionsMenuColumnSelection', 'columns dialog');
    const sortPositions = await page.evaluate(() => ({
      dimension: document.querySelector('.analyticsTransformColumnRow[data-ref="dimension1"] .transformSort').getBoundingClientRect().left,
      measure: document.querySelector('.analyticsTransformColumnRow[data-ref="value"] .transformSort').getBoundingClientRect().left,
    }));
    if (Math.abs(sortPositions.dimension - sortPositions.measure) > 2) {
      throw new Error('Sort controls for dimensions and measures are not aligned');
    }
    await page.locator('.analyticsTransformColumnRow[data-ref="value"] .transformSort').selectOption('DESC');
    await page.locator('#analyticsDialogBtnGo').click();
    steps.push('save reload and validate sorted report');
    await saveAndReloadReport(page, reportName);

    await capture('value_descending');

    let firstRow = (await page.locator('#tableContainer tbody tr').first().innerText()).replace(/\s+/g, ' ').trim();
    const sortedCells = await page.locator('#tableContainer tbody tr').first().locator('td').allTextContents();
    if (sortedCells[0].trim() !== 'Top N' || sortedCells[1].trim() !== 'Dimension 2'
      || Number(sortedCells[2].trim()) !== 5) {
      throw new Error(`Expected first row "Top N | Dimension 2 | 5" after descending value sort, got "${firstRow}"`);
    }

    steps.push('reset sort direction to default');
    await openOptionsMenuItem(page, 'optionsMenuColumnSelection', 'columns dialog reset');
    await page.locator('.analyticsTransformColumnRow[data-ref="value"] .transformSort').selectOption('');
    await page.locator('#analyticsDialogBtnGo').click();
    steps.push('save reload and validate original report');
    await saveAndReloadReport(page, reportName);

    firstRow = (await page.locator('#tableContainer tbody tr').first().innerText()).replace(/\s+/g, ' ').trim();
    if (!firstRow.startsWith('Dimension 1 Dimension 2')) {
      throw new Error(`Expected default ordering to restore the original first row, got "${firstRow}"`);
    }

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
