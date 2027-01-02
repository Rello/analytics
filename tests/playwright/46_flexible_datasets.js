/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');
const {launchBrowser} = require('./browser');
const {closeScenario, fixtureApi, trackFixture} = require('./fixtures/reports');
const {importCsvFixture} = require('./fixtures/files');
const {
  attachPageIssueListeners,
  buildScenarioConfig,
  buildUniqueName,
  createCapture,
  ensureAnalyticsLoaded,
  openReportBasicSettings,
} = require('./common');

const config = buildScenarioConfig('46');
const datasetName = buildUniqueName('Flexible sales');
const legacyName = buildUniqueName('Classic alongside flexible');
const reportName = buildUniqueName('Flexible sales report');

function salesRow([date, region, product, revenue, cost]) {
  return [date, region, product, Number(revenue), Number(cost)];
}

async function assertStoredSales(page, datasetId, columns, expected) {
  const {data, recordIds} = await fixtureApi(page, 'dataset/' + datasetId + '/query', 'POST', {
    aggregate: false, columns,
  });
  const rows = data.map((row, index) => ({id: recordIds[index], values: salesRow(row)}));
  rows.sort((a, b) => a.values[1].localeCompare(b.values[1]));
  assert.deepEqual(rows.map(row => row.values), expected);
  assert.ok(recordIds.every(id => Number.isSafeInteger(id) && id > 0));
  assert.equal(new Set(recordIds).size, expected.length);
  return rows.map(row => row.id);
}

async function assertRelativeDateFilters(page) {
  const dataset = await fixtureApi(page, 'dataset/flexible', 'POST', {
    name: buildUniqueName('Typed dates'),
    columns: [
      {name: 'Day', role: 'dimension', type: 'date'},
      {name: 'Time', role: 'dimension', type: 'datetime'},
      {name: 'Value', role: 'measure', type: 'decimal'},
    ],
  });
  const id = await trackFixture(page, 'dataset', dataset.id);
  const [day, time, amount] = dataset.columns.map(column => column.ref);
  await fixtureApi(page, 'dataset/' + id + '/records', 'POST', {
    schemaVersion: dataset.schemaVersion,
    records: ['2000-01-01', '2099-01-01'].map((date, index) => ({
      values: {[day]: date, [time]: date + 'T12:00:00Z', [amount]: index + 1},
    })),
  });
  const reportId = await trackFixture(page, 'report', await fixtureApi(page, 'report', 'POST', {
    name: buildUniqueName('Typed dates report'), parent: 0, subheader: '', dataset: id, type: 2,
    link: '{}', visualization: 'table', chart: 'column', dimension1: '', dimension2: '', value: '',
  }));
  for (const [dimension, value, option, expected] of [[day, '%today%', 'GT', 2], [time, '%last month%', 'LT', 1]]) {
    const filteroptions = JSON.stringify({filter: [{dimension, option, value}]});
    const result = await fixtureApi(page, 'data/' + reportId + '?' + new URLSearchParams({filteroptions}));
    assert.deepEqual(result.data.map(row => Number(row[2])), [expected]);
    assert.equal(JSON.parse(result.options.filteroptions).filter[0].value, value);
    const applied = JSON.parse(result.filterApplied).filter[0];
    assert.equal(applied.option, option);
    assert.match(applied.value, dimension === day
      ? /^\d{4}-\d{2}-\d{2}$/
      : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/);
  }
}

(async () => {
  const browser = await launchBrowser();
  const page = await browser.newPage({viewport: config.viewport});
  const issues = [];
  const steps = [];
  const capture = createCapture(page, config);

  attachPageIssueListeners(page, issues);

  try {
    steps.push('open analytics and create a classic dataset alongside the flexible one');
    await ensureAnalyticsLoaded(page, config);
    const legacyId = await trackFixture(page, 'dataset', await fixtureApi(page, 'dataset', 'POST', {
      name: legacyName,
      dimension1: 'Object',
      dimension2: 'Date',
      value: 'Value',
    }));
    await fixtureApi(page, 'data/' + legacyId, 'PUT', {
      dimension1: 'North',
      dimension2: '2026-09-01',
      value: '10',
      isDataset: true,
    });

    steps.push('create the flexible schema through the dataset wizard');
    await page.evaluate(() => OCA.Analytics.handlers.create.dataset());
    const datasetNameInput = page.locator('#wizardDatasetName');
    await datasetNameInput.waitFor({state: 'visible'});
    await page.waitForFunction(() => document.activeElement?.id === 'wizardDatasetName');
    await datasetNameInput.fill(datasetName);
    assert.equal(await page.locator('.flexibleDatasetMode').isVisible(), false);
    await page.locator('input[name="wizardDatasetMode"][value="flexible_shared"]').evaluate(input => {
      input.checked = true;
      input.dispatchEvent(new Event('change', {bubbles: true}));
    });
    const rows = page.locator('#wizardDatasetFlexibleColumnList .flexibleColumnRow');
    await rows.nth(2).locator('.flexibleColumnName').fill('Product');
    await rows.nth(2).locator('.flexibleColumnType').selectOption('text');
    await rows.nth(2).locator('.flexibleColumnRole').selectOption('dimension');
    await page.locator('#wizardDatasetFlexibleAddColumn').click();
    await page.locator('#wizardDatasetFlexibleAddColumn').click();
    await rows.nth(3).locator('.flexibleColumnName').fill('Revenue');
    await rows.nth(4).locator('.flexibleColumnName').fill('Cost');
    const createResponse = page.waitForResponse(response => response.request().method() === 'POST'
      && response.url().endsWith('/apps/analytics/dataset/flexible'));
    await datasetNameInput.press('Enter');
    const created = await (await createResponse).json();
    const datasetId = await trackFixture(page, 'dataset', created.id);
    assert.equal(created.storageMode, 'flexible_shared');
    assert.deepEqual(created.columns.map(column => column.name), ['Date', 'Region', 'Product', 'Revenue', 'Cost']);
    await page.waitForFunction(id => Number(OCA.Analytics.currentDataset) === id, datasetId);

    const descriptor = await fixtureApi(page, 'dataset/' + datasetId);
    const refs = Object.fromEntries(descriptor.columns.map(column => [column.name, column.ref]));
    const projection = [refs.Date, refs.Region, refs.Product, refs.Revenue, refs.Cost];

    steps.push('import columns in dataset order twice');
    await page.locator('#tabHeaderData').click();
    await page.locator('#flexibleRecordForm').waitFor({state: 'visible'});
    await page.locator('#dataImportSectionHeaderH3').click();
    await page.locator('#importDataClipboardButton').click();
    const firstImport = [
      'Date,Region,Product,Revenue,Cost',
      '2026-09-01,Germany,Cloud,100.00,60.00',
      '2026-09-01,France,Cloud,50.00,30.00',
    ].join('\n');
    await page.locator('#importDataClipboardText').fill(firstImport);
    assert.equal(await page.locator('#flexibleImportSettings').count(), 0);
    let importResponse = page.waitForResponse(response => response.request().method() === 'POST'
      && response.url().endsWith('/apps/analytics/data/importCSV'));
    await page.locator('#importDataClipboardButtonGo').click();
    assert.deepEqual(
      (({insert, update, error}) => ({insert, update, error}))(await (await importResponse).json()),
      {insert: 2, update: 0, error: 0}
    );
    const originalIds = await assertStoredSales(page, datasetId, projection, [
      ['2026-09-01', 'France', 'Cloud', 50, 30],
      ['2026-09-01', 'Germany', 'Cloud', 100, 60],
    ]);

    steps.push('update one flexible record by file and preserve both record IDs');
    const fileImport = await importCsvFixture(page, datasetId,
      'Date,Region,Product,Revenue,Cost\n2026-09-01,Germany,Cloud,123.45,60.1234567891');
    assert.deepEqual([fileImport.insert, fileImport.update, fileImport.error], [0, 1, 0]);
    assert.deepEqual(await assertStoredSales(page, datasetId, projection, [
      ['2026-09-01', 'France', 'Cloud', 50, 30],
      ['2026-09-01', 'Germany', 'Cloud', 123.45, 60.1234567891],
    ]), originalIds);

    const secondImport = [
      '2026-09-01,Germany,Cloud,120.00,70.00',
      '2026-09-01,France,Cloud,55.00,31.00',
    ].join('\n');
    await page.locator('#importDataClipboardText').fill(secondImport);
    importResponse = page.waitForResponse(response => response.request().method() === 'POST'
      && response.url().endsWith('/apps/analytics/data/importCSV'));
    await page.locator('#importDataClipboardButtonGo').click();
    assert.deepEqual(
      (({insert, update, error}) => ({insert, update, error}))(await (await importResponse).json()),
      {insert: 0, update: 2, error: 0}
    );
    const updatedSales = [
      ['2026-09-01', 'France', 'Cloud', 55, 31],
      ['2026-09-01', 'Germany', 'Cloud', 120, 70],
    ];
    assert.deepEqual(await assertStoredSales(page, datasetId, projection, updatedSales), originalIds,
      'An update must preserve the identity of each record');
    assert.equal(await page.locator('#flexibleRecordPreview').count(), 0);
    const regionInput = page.locator('#flexibleRecordForm [data-flexible-column-ref="' + refs.Region + '"]');
    assert.equal(await page.locator('#flexibleRecordForm .analyticsVariableToggle').count(), 0);
    await regionInput.click();
    await page.locator('#tmpList li', {hasText: 'Germany'}).waitFor();
    assert.equal(await page.locator('#tmpList li', {hasText: 'France'}).count(), 1);
    await page.locator('#tmpList li', {hasText: 'Germany'}).click();
    assert.equal(await regionInput.inputValue(), 'Germany');
    await capture('mapped_records');

    steps.push('create and render a normal report with two measures');
    const reportId = await trackFixture(page, 'report', await fixtureApi(page, 'report', 'POST', {
      name: reportName,
      subheader: 'Stable flexible references',
      parent: 0,
      type: 2,
      dataset: datasetId,
      link: '{}',
      visualization: 'ct',
      chart: 'column',
      dimension1: '',
      dimension2: '',
      value: '',
    }));
    await page.goto(config.baseUrl + 'r/' + reportId, {waitUntil: 'domcontentloaded'});
    await page.waitForFunction(id => Number(OCA.Analytics.currentReportData?.options?.id) === id
      && OCA.Analytics.currentReportData?.data?.length === 2, reportId);
    assert.deepEqual(await page.evaluate(() => OCA.Analytics.currentReportData.header),
      ['Date', 'Region', 'Product', 'Revenue', 'Cost']);
    assert.deepEqual(await page.evaluate(() => OCA.Analytics.currentReportData.columnRefs),
      [refs.Date, refs.Region, refs.Product, refs.Revenue, refs.Cost]);
    const chartLabels = await page.evaluate(() => OCA.Analytics.chartObject.data.datasets.map(dataset => dataset.label));
    assert.ok(chartLabels.includes('Germany · Cloud · Revenue'));
    assert.ok(chartLabels.includes('Germany · Cloud · Cost'));

    steps.push('insert a report variable in the flexible report sidebar');
    await openReportBasicSettings(page, reportName);
    await page.locator('#sidebarReportSubheader').press('End');
    await page.locator('#sidebarReportSubheader + button').click();
    await page.locator('.analyticsVariables:visible').getByText('%owner%', {exact: true}).click();
    assert.equal(await page.locator('#sidebarReportSubheader').inputValue(), 'Stable flexible references%owner%');

    steps.push('use the same three modes and mapping controls for a classic report');
    const legacyReportId = await trackFixture(page, 'report', await fixtureApi(page, 'report', 'POST', {
      name: legacyName + ' report',
      subheader: 'Generic chart mapping',
      parent: 0,
      type: 2,
      dataset: legacyId,
      link: '{}',
      visualization: 'ct',
      chart: 'column',
      dimension1: 'Object',
      dimension2: 'Date',
      value: 'Value',
    }));
    await page.goto(config.baseUrl + 'r/' + legacyReportId, {waitUntil: 'domcontentloaded'});
    await page.waitForFunction(id => Number(OCA.Analytics.currentReportData?.options?.id) === id, legacyReportId);
    await page.evaluate(() => OCA.Analytics.Filter.openChartOptionsDialog());
    await page.locator('#chartColumnMappingSection').waitFor({state: 'visible'});
    assert.equal(await page.locator('input[name="analyticsModel"]').count(), 3);
    assert.equal(await page.locator('#chartColumnSeries .chartColumnSelection[data-column-id="0"]').count(), 1);
    await page.locator('label[for="analyticsModelOpt2"]').click();
    assert.equal(await page.locator('#chartColumnCategoryLabel').innerText(), 'Series label column');
    await page.locator('#analyticsDialogBtnGo').click();
    await page.waitForFunction(() => !OCA.Analytics.currentXhrRequest
      && OCA.Analytics.ChartOptions.getGuiState(
        OCA.Analytics.currentReportData.options.chartoptions
      ).model === 'accountModel');
    assert.deepEqual(await page.evaluate(() => OCA.Analytics.chartObject.data.datasets.map(dataset => dataset.label)),
      ['North']);
    await page.evaluate(() => OCA.Analytics.Filter.openChartOptionsDialog());
    await page.locator('#chartColumnMappingSection').waitFor({state: 'visible'});
    await page.locator('label[for="analyticsModelOpt3"]').click();
    assert.equal(await page.locator('#chartColumnCategoryLabel').innerText(), 'Time / X-axis');
    await page.locator('#analyticsDialogBtnCancel').click();
    await page.goto(config.baseUrl + 'r/' + reportId, {waitUntil: 'domcontentloaded'});
    await page.waitForFunction(id => Number(OCA.Analytics.currentReportData?.options?.id) === id, reportId);

    steps.push('customize chart-only data mapping without changing report columns');
    await page.evaluate(() => OCA.Analytics.Filter.openChartOptionsDialog());
    await page.locator('#chartColumnMappingSection').waitFor({state: 'visible'});
    assert.equal(await page.locator('#chartDataFormatSection').isVisible(), true);
    assert.equal(await page.locator('#chartColumnMappingStatus').innerText(), 'Automatic chart mapping');
    await page.locator(`#chartColumnSeries .chartColumnSelection[data-column-id="${refs.Product}"] .chartColumnRemove`).click();
    await page.locator(`#chartColumnValues .chartColumnSelection[data-column-id="${refs.Cost}"] .chartColumnRemove`).click();
    await page.locator('#analyticsDialogBtnGo').click();
    await page.waitForFunction(() => !document.getElementById('analytics_dialog_container')
      && !OCA.Analytics.currentXhrRequest
      && OCA.Analytics.chartObject?.data?.datasets?.length > 0);
    assert.deepEqual(await page.evaluate(() => OCA.Analytics.currentReportData.header),
      ['Date', 'Region', 'Product', 'Revenue', 'Cost']);
    assert.deepEqual((await page.evaluate(() => OCA.Analytics.chartObject.data.datasets
      .map(dataset => dataset.label))).sort(), ['France', 'Germany']);

    steps.push('persist a stable table layout and Region filter');
    await page.evaluate(() => OCA.Analytics.Filter.openTableOptionsDialog());
    await page.locator('#analyticsDialogContainer .tableOptionsLayoutItem').first().waitFor();
    assert.equal(await page.locator('#analyticsDialogContainer [data-column-ref]').count(), 5);
    await page.locator('#analyticsDialogBtnGo').click();
    await page.waitForFunction(() => OCA.Analytics.unsavedChanges === true);
    await page.evaluate(() => OCA.Analytics.Filter.openFilterDialog());
    await page.locator('#filterDialogDimension').selectOption(refs.Region);
    await page.locator('#filterDialogValue').fill('Germany');
    await page.locator('#analyticsDialogBtnGo').click();
    await page.waitForFunction(() => OCA.Analytics.currentReportData?.data?.length === 1);
    const saveResponse = page.waitForResponse(response => response.request().method() === 'POST'
      && response.url().endsWith('/apps/analytics/report/' + reportId + '/options'));
    await page.locator('#saveIcon').click();
    const saved = await saveResponse;
    assert.equal(saved.status(), 200);
    assert.equal(await saved.json(), true);

    steps.push('rename and reorder schema columns without breaking report state');
    const latestDescriptor = await fixtureApi(page, 'dataset/' + datasetId);
    const byName = Object.fromEntries(latestDescriptor.columns.map(column => [column.name, column]));
    const schemaColumn = (column, name = column.name) => ({
      ref: column.ref,
      name,
      type: column.type,
      role: column.role,
      nullable: column.nullable,
      defaultAggregation: column.defaultAggregation,
    });
    const changedDescriptor = await fixtureApi(page, 'dataset/' + datasetId + '/schema', 'PUT', {
      expectedSchemaVersion: latestDescriptor.schemaVersion,
      name: datasetName,
      columns: [
        schemaColumn(byName.Revenue, 'Net Revenue'),
        schemaColumn(byName.Cost),
        schemaColumn(byName.Date),
        schemaColumn(byName.Region),
        schemaColumn(byName.Product),
      ],
    });
    assert.equal(changedDescriptor.columns.find(column => column.ref === refs.Revenue).name, 'Net Revenue');
    await page.reload({waitUntil: 'domcontentloaded'});
    await page.waitForFunction(id => Number(OCA.Analytics.currentReportData?.options?.id) === id
      && OCA.Analytics.currentReportData?.data?.length === 1, reportId);
    assert.deepEqual(await page.evaluate(() => OCA.Analytics.currentReportData.header),
      ['Date', 'Region', 'Product', 'Net Revenue', 'Cost']);
    const filteredRows = await page.evaluate(() => OCA.Analytics.currentReportData.data);
    assert.deepEqual(filteredRows.map(salesRow), [updatedSales[1]]);
    assert.equal(await page.evaluate(ref => OCA.Analytics.currentReportData.options.filteroptions.filter[0].dimension === ref, refs.Region), true);
    assert.equal(await page.evaluate(ref => OCA.Analytics.currentReportData.options.tableoptions.layout.rows.includes(ref), refs.Revenue), true);
    assert.deepEqual(await page.evaluate(() => OCA.Analytics.ChartOptions.getGuiState(
      OCA.Analytics.currentReportData.options.chartoptions
    ).columnMapping), {
      category: refs.Date,
      series: [refs.Region],
      measures: [refs.Revenue],
    });
    assert.equal(await page.evaluate(() => Object.hasOwn(OCA.Analytics.currentReportData.options.dataoptions, 'flexibleQuery')), false);
    assert.deepEqual(await page.evaluate(() => OCA.Analytics.chartObject.data.datasets.map(dataset => dataset.label)),
      ['Germany']);
    assert.deepEqual(await page.evaluate(() => OCA.Analytics.chartObject.data.datasets[0].data.map(point => point.y)),
      [120], 'Chart must plot revenue, not cost');
    await capture('stable_report_after_schema_change');
    steps.push('resolve relative filters according to the date and datetime column types');
    await assertRelativeDateFilters(page);

    const result = {
      scriptId: config.scriptId,
      status: issues.length ? 'FAIL' : 'PASS',
      baseUrl: config.baseUrl,
      finalUrl: page.url(),
      datasetName,
      reportName,
      steps,
      issues,
    };
    console.log(JSON.stringify(result, null, 2));
    if (result.status !== 'PASS') process.exitCode = 1;
  } catch (error) {
    const result = {
      scriptId: config.scriptId,
      status: 'FAIL',
      baseUrl: config.baseUrl,
      finalUrl: page.url(),
      datasetName,
      reportName,
      steps,
      issues: issues.concat([`fatal:${error.stack || error.message}`]),
    };
    await capture('failure_state').catch(() => {});
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = 1;
  } finally {
    await closeScenario(page, browser);
  }
})();
