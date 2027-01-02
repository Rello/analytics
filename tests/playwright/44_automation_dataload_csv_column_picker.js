/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const {launchBrowser} = require('./browser');
const { createReportFixture, closeScenario, fixtureApi } = require('./fixtures/reports');
const { uploadFileFixture, deleteFileFixture, importCsvFixture } = require('./fixtures/files');
const {
  assertSimulationData,
  attachPageIssueListeners,
  buildScenarioConfig,
  buildUniqueName,
  chooseLocalFile,
  clickFirst,
  closeAnalyticsDialog,
  createCapture,
  createDataloadEntry,
  deleteCurrentDataloadEntry,
  ensureAnalyticsLoaded,
  fillRequired,
  openReportAutomationTab,
  openDataloadEntry,
  selectDataloadSource,
  waitForToastAndDismiss,
} = require('./common');

const config = buildScenarioConfig('44');
const reportName = buildUniqueName('Playwright Regression', process.env.REPORT_NAME);
const dataloadName = 'Test Dataload ' + randomUUID();
const fileName = 'analytics-' + randomUUID() + '.csv';
const customColumnValues = ['Solar', 'Manual month'];

(async () => {
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: config.viewport });
  const issues = [];
  const steps = [];
  const capture = createCapture(page, config);
  let uploaded;

  attachPageIssueListeners(page, issues);

  try {
    steps.push('open analytics');
    await ensureAnalyticsLoaded(page, config);

    steps.push('prepare stored dataset report');
    const {reportId, datasetId} = await createReportFixture(page, reportName, {seed: true});

    steps.push('upload private CSV fixture');
    const csv = 'Date;Value\n2022-09-06;1.234,50\n2022-09-06;2,50\n2022-09-07;1000000000,0000000001\n2022-09-07;-1000000000';
    uploaded = await uploadFileFixture(page, fileName, csv, 'text/csv');
    const replacement = await fixtureApi(page, 'dataload', 'POST', {datasetId, datasourceId: 1});
    await fixtureApi(page, 'dataload/' + replacement.id, 'PUT', {
      name: 'Replace', schedule: '', option: JSON.stringify({link: '/' + fileName, delete: 'true'}),
    });

    steps.push('open automation tab');
    await openReportAutomationTab(page, reportName, {reportId, datasetId});

    steps.push('create local csv dataload');
    // The final list replaces the built-in options when registered providers arrive.
    await page.waitForFunction(() => OCA.Analytics.Datasource.registeredDatasourceLoading === false);
    await selectDataloadSource(page, 'Nextcloud Files: CSV');
    const dataloadId = String(await createDataloadEntry(page));
    await openDataloadEntry(page, replacement.id);
    assert.equal(await page.locator('#delete').inputValue(), 'true');
    await openDataloadEntry(page, dataloadId);
    await fillRequired(page, '#dataloadName', dataloadName, 'dataload name');
    await clickFirst(page, ['#link'], 'local file picker');
    await chooseLocalFile(page, fileName);
    const path = page.locator('#link');
    const selectedFile = await path.inputValue();
    await page.locator('#link + button').click();
    await path.click();
    await path.evaluate(input => input.setSelectionRange(input.value.length - 4, input.value.length - 4));
    await page.locator('.analyticsVariables:visible').getByText('%today%(Y-m-d)', {exact: true}).click();
    assert.equal(await path.inputValue(), selectedFile.slice(0, -4) + '%today%(Y-m-d).csv');
    await path.fill(selectedFile);
    await fillRequired(page, '#offset', '0', 'csv offset');

    steps.push('open column picker for datasource without rows');
    const emptyPreviewUrl = /\/apps\/analytics\/data(?:\?.*)?$/;
    await page.route(emptyPreviewUrl, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          header: ['Date', 'Value'],
          data: [],
          error: 0,
        }),
      });
    });
    await clickFirst(page, ['#columns'], 'columns dialog without preview rows');
    const emptyPreviewRows = page.locator('#sortable-list > li');
    await emptyPreviewRows.first().waitFor({ state: 'visible', timeout: 10000 });
    const emptyPreviewRowCount = await emptyPreviewRows.count();
    if (emptyPreviewRowCount !== 2) {
      throw new Error(`Expected 2 column rows without preview data, got ${emptyPreviewRowCount}`);
    }
    for (let index = 0; index < 2; index += 1) {
      const previewText = await emptyPreviewRows.nth(index).locator('span').nth(1).textContent();
      if (previewText !== '') {
        throw new Error(`Expected empty preview text for column ${index + 1}, got "${previewText}"`);
      }
    }
    await closeAnalyticsDialog(page);
    await page.unroute(emptyPreviewUrl);

    steps.push('store exact CSV sums alongside existing data');
    assert.equal(await page.locator('#numberFormat').inputValue(), 'default');
    await page.getByRole('combobox', {name: 'Input number format'}).selectOption('comma');
    await page.locator('#dataloadSchedule').selectOption('h');
    await page.locator('#dataloadUpdateButton').click();
    await waitForToastAndDismiss(page);
    const {dataloads} = await fixtureApi(page, 'dataload?datasetId=' + datasetId);
    const options = id => JSON.parse(dataloads.find(job => String(job.id) === String(id)).option);
    assert.equal(options(replacement.id).delete, 'true');
    assert.equal(options(dataloadId).delete, 'false');
    const before = (await fixtureApi(page, 'data/' + reportId)).data;
    const load = await fixtureApi(page, 'dataload/execute', 'POST', {dataloadId});
    assert.deepEqual([load.insert, load.error], [2, 0]);
    const after = (await fixtureApi(page, 'data/' + reportId)).data;
    assert.deepEqual(after.filter(row => !row[0].startsWith('2022-')), before);
    assert.deepEqual(after.filter(row => row[0].startsWith('2022-')).map(row => [row[0], Number(row[2])]),
      [['2022-09-06', 1237], ['2022-09-07', 0.0000000001]]);

    steps.push('configure column picker');
    await clickFirst(page, ['#columns'], 'columns dialog');
    await page.locator('.analyticsDialogHeader, #analyticsDialogContainer h2').filter({ hasText: 'Column Picker' }).first()
      .waitFor({ state: 'visible', timeout: 10000 });
    // Both amounts for the first day must be parsed before aggregation.
    assert.equal(await page.locator('#sortable-list > li').nth(1).locator('span').nth(1).textContent(), '1237');
    await page.locator('[id="1"]').first().check();
    for (const value of customColumnValues) {
      await clickFirst(page, ['#addColumnButton'], 'add custom column');
      const customEditor = page.locator('#sortable-list > li').filter({ hasText: 'Custom Column' }).locator('input[type=text]').last();
      await page.locator('#sortable-list .analyticsVariableToggle').last().click();
      await page.locator('.analyticsVariables:visible').getByText('%today%', {exact: true}).click();
      assert.equal(await customEditor.inputValue(), '%today%');
      await customEditor.fill(value);
    }
    await clickFirst(page, ['#analyticsDialogBtnGo', '.oc-dialog-buttonrow > .primary'], 'column picker confirm');

    const columnsValue = await page.locator('#columns').first().inputValue();
    if (columnsValue !== `1,${customColumnValues.join(',')}`) {
      throw new Error(`Expected selected columns "1,${customColumnValues.join(',')}", got "${columnsValue}"`);
    }

    await capture('dataload_csv_column_picker');

    steps.push('update local csv dataload');
    await clickFirst(page, ['#dataloadUpdateButton'], 'update dataload');
    await waitForToastAndDismiss(page);

    steps.push('reopen custom columns in column picker');
    await openReportAutomationTab(page, reportName, {reportId, datasetId});
    await openDataloadEntry(page, dataloadId);
    await clickFirst(page, ['#columns'], 'columns dialog with custom columns');
    await page.locator('.analyticsDialogHeader, #analyticsDialogContainer h2').filter({ hasText: 'Column Picker' }).first()
      .waitFor({ state: 'visible', timeout: 10000 });

    const customRows = page.locator('#sortable-list > li').filter({ hasText: 'Custom Column' });
    await customRows.first().waitFor({ state: 'visible', timeout: 10000 });
    const customRowCount = await customRows.count();
    if (customRowCount !== customColumnValues.length) {
      throw new Error(`Expected ${customColumnValues.length} custom column rows, got ${customRowCount}`);
    }
    for (let index = 0; index < customColumnValues.length; index += 1) {
      const row = customRows.nth(index);
      const editor = row.locator('input[type=text]').first();
      const editorText = await editor.inputValue();
      if (editorText !== customColumnValues[index]) {
        throw new Error(`Expected custom column value "${customColumnValues[index]}", got "${editorText}"`);
      }
      const backgroundColor = await row.evaluate((node) => getComputedStyle(node).backgroundColor);
      const expectedColor = await row.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--color-warning-hover').trim());
      const expectedColorProbe = await page.evaluate((color) => {
        const probe = document.createElement('div');
        probe.style.backgroundColor = color;
        document.body.appendChild(probe);
        const computedColor = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return computedColor;
      }, expectedColor);
      if (backgroundColor !== expectedColorProbe) {
        throw new Error(`Expected custom column warning background "${expectedColorProbe}", got "${backgroundColor}"`);
      }
    }
    const obsoleteHintIdCount = await page.locator('#addColumnHint').count();
    const obsoleteHintTextCount = await page.getByText(/Previous Values|Vorherige Werte/).count();
    if (obsoleteHintIdCount !== 0 || obsoleteHintTextCount !== 0) {
      throw new Error('Previous Values hint should not be shown for editable custom columns');
    }
    await capture('dataload_csv_column_picker_custom_columns');
    await customRows.first().locator('input[type=text]').first().fill('Solar edited');
    await clickFirst(page, ['#analyticsDialogBtnGo', '.oc-dialog-buttonrow > .primary'], 'column picker custom confirm');
    const editedColumnsValue = await page.locator('#columns').first().inputValue();
    if (editedColumnsValue !== '1,Solar edited,Manual month') {
      throw new Error(`Expected edited custom columns "1,Solar edited,Manual month", got "${editedColumnsValue}"`);
    }
    await clickFirst(page, ['#dataloadUpdateButton'], 'update edited custom dataload');
    await waitForToastAndDismiss(page);

    steps.push('execute local csv dataload');
    await clickFirst(page, ['.dataloadItem:has([aria-expanded=true]) .dataloadTest'], 'execute dataload');
    await assertSimulationData(page, JSON.stringify([
      ['2022-09-06', 'Solar edited', 'Manual month'],
      ['2022-09-07', 'Solar edited', 'Manual month'],
    ], null, 2));
    await closeAnalyticsDialog(page);

    steps.push('persist schedule and reopen entry');
    assert.equal(await page.locator('#dataloadDetail').getAttribute('data-dataload-id'), dataloadId);
    const activeRow = page.locator('.dataloadItem[data-dataload-id="' + dataloadId + '"]');
    assert.equal(await activeRow.locator('.dataloadTitle').textContent(), dataloadName);
    assert.equal(await activeRow.locator('.dataloadScheduleLabel').textContent(), 'Hourly');
    await capture('automation_editor');
    await page.locator('#delete').selectOption('true');
    await page.locator('#dataloadSchedule').selectOption('b');
    await page.locator('#dataloadCancelButton').click();
    const unchanged = (await fixtureApi(page, 'dataload?datasetId=' + datasetId)).dataloads.find(job => String(job.id) === dataloadId);
    assert.equal(unchanged.schedule, 'h');
    assert.equal(JSON.parse(unchanged.option).delete, 'false');
    await openDataloadEntry(page, dataloadId);
    await page.locator('#dataloadSchedule').selectOption({label: 'Daily'});
    const [saved] = await Promise.all([
      page.waitForResponse(r => r.request().method() === 'PUT' && r.url().endsWith('/dataload/' + dataloadId)),
      page.locator('#dataloadUpdateButton').click(),
    ]);
    assert.equal(saved.status(), 200);
    assert.equal((await saved.json()).update, true);
    await waitForToastAndDismiss(page);
    assert.equal(await activeRow.locator('.dataloadScheduleLabel').textContent(), 'Daily');
    await activeRow.locator('.dataloadToggle').click();
    await capture('automation_list');
    await page.goto(config.baseUrl + 'r/' + reportId, {waitUntil: 'domcontentloaded'});
    await page.waitForFunction(id => Number(window.OCA?.Analytics?.currentReportData?.options?.id) === id, reportId);
    await openReportAutomationTab(page, reportName, {reportId, datasetId});
    await openDataloadEntry(page, dataloadId);
    assert.equal(await page.locator('#dataloadDetail').getAttribute('data-dataload-id'), dataloadId);
    assert.equal(await page.locator('#dataloadSchedule').inputValue(), 'd');
    assert.equal(await page.locator('#columns').inputValue(), editedColumnsValue);
    assert.equal(await page.locator('#numberFormat').inputValue(), 'comma');

    steps.push('cleanup local csv dataload');
    await deleteCurrentDataloadEntry(page, datasetId, dataloadId);
    await openDataloadEntry(page, replacement.id);
    await deleteCurrentDataloadEntry(page, datasetId, replacement.id);

    steps.push('verify manual file import and partial failure');
    const simple = await importCsvFixture(page, datasetId, 'Region;Amount\nWest;12.345');
    const partial = await importCsvFixture(page, datasetId, 'Region;Month;Other;Amount\nEast;May;999;22\nBad;May;12;invalid');
    assert.deepEqual([simple.insert, simple.error, partial.insert, partial.error], [1, 0, 1, 1]);
    assert.match(partial.message, /valid number/);
    const stored = (await fixtureApi(page, 'data/' + reportId)).data;
    assert.deepEqual(stored.filter(row => !['West', 'East'].includes(row[0])), after);
    assert.equal(Number(stored.find(row => row[0] === 'West')[2]), 12.345);
    const east = stored.find(row => row[0] === 'East');
    assert.deepEqual([east[1], Number(east[2])], ['May', 22]);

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
    try {
      if (uploaded) await deleteFileFixture(page, uploaded);
    } finally {
      await closeScenario(page, browser);
    }
  }
})();
