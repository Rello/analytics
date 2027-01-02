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
  addReportDataRow,
  clickFirst,
  ensureAnalyticsLoaded,
  attachPageIssueListeners,
  createCapture,
  ensureStoredReportWithDefaultData,
  openReportBasicSettings,
  openReportDataTab,
  openExistingReport,
  openOptionsMenuItem,
  saveAndReloadReport,
} = require('./common');

const config = buildScenarioConfig('26');
const reportName = buildUniqueName('Playwright Regression', process.env.REPORT_NAME);

async function openChartOptions(page, label) {
  await openOptionsMenuItem(page, 'optionsMenuChartOptions', label);
  await page.locator('.analyticsEnhancedDialogNavButton').filter({hasText: 'Advanced'}).click();
  await page.locator('#optionsYAxis0').waitFor({ state: 'visible', timeout: 15000 });
}

async function applyOptions(page, visualization = 'ct') {
  await page.locator('#analyticsDialogBtnGo').click();
  // Apply replaces the report canvas via XHR without a page navigation.
  await page.waitForFunction(expected => {
    const {currentXhrRequest, currentReportData, chartObject} = OCA.Analytics;
    if (currentXhrRequest || currentReportData.options?.visualization !== expected) return false;
    return expected === 'table' ? !chartObject : chartObject?.canvas === document.getElementById('myChart');
  }, visualization, {timeout: 15000});
}

async function getSelectedAnalyticsModel(page) {
  return page.locator('input[name="analyticsModel"]:checked').getAttribute('id');
}

async function setAnalyticsModel(page, selector) {
  await page.locator(selector).evaluate((node) => {
    node.checked = true;
    node.dispatchEvent(new Event('change', { bubbles: true }));
  });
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

    steps.push('open seeded report');
    const seedState = await ensureStoredReportWithDefaultData(page, reportName, 'Chart options regression');
    steps.push(`report ${seedState}`);
    const initialReportChart = await page.evaluate(() => OCA.Analytics.currentReportData.options.chart || '');

    steps.push('chart type draft, cancel, and persistence through report Save');
    await openOptionsMenuItem(page, 'optionsMenuChartOptions', 'chart type');
    const chartTypeSection = page.locator('#chartTypeSection');
    await chartTypeSection.waitFor({state: 'visible'});
    if (await page.locator('input[name="analyticsChartType"]').count() !== 10) {
      throw new Error('Expected nine chart types and No');
    }
    await page.locator('label[for="chartType_area"]').click();
    await capture('chart_type_selector');
    await page.locator('#analyticsDialogBtnCancel').click();
    if (await page.evaluate(() => OCA.Analytics.currentReportData.options.chart || '') !== initialReportChart) {
      throw new Error('Cancel must preserve the report chart type');
    }
    await openOptionsMenuItem(page, 'optionsMenuChartOptions', 'chart type Apply');
    await page.locator('label[for="chartType_area"]').click();
    await applyOptions(page);
    await saveAndReloadReport(page, reportName);
    if (await page.evaluate(() => OCA.Analytics.currentReportData.options.chart) !== 'area') {
      throw new Error('Chart type must survive Save and reload');
    }
    await openReportBasicSettings(page, reportName);
    if (await page.locator('#sidebarReportChart').inputValue() !== 'area') {
      throw new Error('Dialog and sidebar must use the same chart field');
    }
    await openExistingReport(page, reportName);
    await openOptionsMenuItem(page, 'optionsMenuChartOptions', 'restore chart type');
    await page.locator('label[for="chartType_' + (initialReportChart || 'column') + '"]').click();
    await applyOptions(page);
    await saveAndReloadReport(page, reportName);

    steps.push('chart and table visibility, disabled controls, and persistence');
    for (const [menu, card, visualization, disabledSelector] of [
      ['optionsMenuChartOptions', 'chartType_none', 'table', '#chartColumnMappingSection'],
      ['optionsMenuChartOptions', 'chartType_column', 'ct', null],
      ['optionsMenuTableOptions', 'tableModeNone', 'chart', '.tableOptionsLayout'],
      ['optionsMenuTableOptions', 'tableModeList', 'ct', null],
    ]) {
      await openOptionsMenuItem(page, menu, 'visibility');
      await page.locator('label[for="' + card + '"]').click();
      if (disabledSelector && !await page.locator(disabledSelector).evaluate(node => node.inert)) {
        throw new Error('Disabled visualization controls must be inert');
      }
      await capture(card);
      await applyOptions(page, visualization);
      await saveAndReloadReport(page, reportName);
      if (await page.evaluate(() => OCA.Analytics.currentReportData.options.visualization) !== visualization) {
        throw new Error('Visualization must survive Save and reload: ' + visualization);
      }
      for (const id of ['optionsMenuChartOptions', 'optionsMenuTableOptions']) {
        if (await page.locator('#' + id).isDisabled()) throw new Error('Both option menus must remain enabled');
      }
    }

    steps.push('ensure a fifth chart series');
    const initialSeriesCount = await page.evaluate(() => OCA.Analytics.chartObject.data.datasets.length);
    if (initialSeriesCount < 5) {
      await openReportDataTab(page, reportName);
      await addReportDataRow(page, 'Legend Fifth Series', 'Dimension 2', '3');
      await openExistingReport(page, reportName);
    }

    steps.push('save disabled fifth legend series');
    await page.evaluate(() => {
      const legend = OCA.Analytics.chartObject.legend;
      legend.options.onClick(null, {datasetIndex: -1}, legend);
    });
    await saveAndReloadReport(page, reportName);
    const fifthDatasetIndex = 4;
    if (!(await page.evaluate((index) => OCA.Analytics.chartObject.isDatasetVisible(index), fifthDatasetIndex))) {
      throw new Error('Expected Show all to activate the fifth chart series');
    }
    await page.evaluate((index) => {
      const legend = OCA.Analytics.chartObject.legend;
      const legendItem = legend.legendItems.find((item) => item.datasetIndex === index);
      legend.options.onClick(null, legendItem, legend);
    }, fifthDatasetIndex);
    if (!(await page.locator('#saveIcon').isVisible())) {
      throw new Error('Expected disabling the fifth chart series to trigger the save report button');
    }
    await saveAndReloadReport(page, reportName);
    const savedFifthSeriesState = await page.evaluate((index) => ({
      visible: OCA.Analytics.chartObject.isDatasetVisible(index),
      hidden: OCA.Analytics.currentReportData.options.dataoptions[index]?.hidden,
    }), fifthDatasetIndex);
    if (savedFifthSeriesState.visible !== false || savedFifthSeriesState.hidden !== true) {
      throw new Error(`Expected disabled fifth chart series to survive reload: ${JSON.stringify(savedFifthSeriesState)}`);
    }
    await page.evaluate(() => {
      const legend = OCA.Analytics.chartObject.legend;
      legend.options.onClick(null, {datasetIndex: -1}, legend);
    });
    await saveAndReloadReport(page, reportName);

    steps.push('toggle chart legend item and validate save trigger');
    const initialLegendItemState = await page.evaluate(() => {
      OCA.Analytics.unsavedChanges = false;
      OCA.Analytics.Filter.toggleSaveButtonDisplay();
      const legend = OCA.Analytics.chartObject.legend;
      const legendItem = legend.legendItems.find((item) => item.datasetIndex !== -1 && item.hidden === false);
      const state = {datasetIndex: legendItem.datasetIndex, hidden: legendItem.hidden};
      legend.options.onClick(null, legendItem, legend);
      return state;
    });
    if (!(await page.locator('#saveIcon').isVisible())) {
      throw new Error('Expected a chart legend item selection to trigger the save report button');
    }
    const pendingLegendItemHidden = await page.evaluate((datasetIndex) =>
      OCA.Analytics.currentReportData.options.dataoptions[datasetIndex]?.hidden,
    initialLegendItemState.datasetIndex);
    if (pendingLegendItemHidden !== !initialLegendItemState.hidden) {
      throw new Error('Expected chart legend item visibility to update pending data options immediately');
    }
    await saveAndReloadReport(page, reportName);
    const savedLegendItemState = await page.evaluate((datasetIndex) => ({
      dataOptions: OCA.Analytics.currentReportData.options.dataoptions,
      datasetHidden: OCA.Analytics.chartObject.data.datasets[datasetIndex].hidden,
      legendHidden: OCA.Analytics.chartObject.legend.legendItems
        .find((item) => item.datasetIndex === datasetIndex)?.hidden,
    }), initialLegendItemState.datasetIndex);
    if (savedLegendItemState.legendHidden !== !initialLegendItemState.hidden) {
      throw new Error(`Expected saved chart legend item visibility to survive reload: ${JSON.stringify(savedLegendItemState)}`);
    }

    steps.push('preserve legend item visibility through chart options');
    await openChartOptions(page, 'chart options legend preservation');
    await applyOptions(page);
    const legendHiddenAfterChartOptions = await page.evaluate((datasetIndex) =>
      OCA.Analytics.chartObject.legend.legendItems
        .find((item) => item.datasetIndex === datasetIndex)?.hidden,
    initialLegendItemState.datasetIndex);
    if (legendHiddenAfterChartOptions !== !initialLegendItemState.hidden) {
      throw new Error('Expected chart options dialog to preserve saved legend item visibility');
    }

    steps.push('restore hidden series through show all');
    const showAllState = await page.evaluate((datasetIndex) => {
      const legend = OCA.Analytics.chartObject.legend;
      legend.options.onClick(null, {datasetIndex: -1}, legend);
      return {
        visible: OCA.Analytics.chartObject.isDatasetVisible(datasetIndex),
        savedHidden: OCA.Analytics.currentReportData.options.dataoptions[datasetIndex]?.hidden,
      };
    }, initialLegendItemState.datasetIndex);
    if (showAllState.visible !== true || showAllState.savedHidden !== false) {
      throw new Error(`Expected Show all to restore and synchronize the hidden series: ${JSON.stringify(showAllState)}`);
    }

    steps.push('toggle chart legend and validate save trigger');
    const initialLegendDisplay = await page.evaluate(() => OCA.Analytics.chartObject.legend.options.display);
    await clickFirst(page, ['#chartLegend'], 'chart legend toggle');
    const toggledLegendDisplay = !initialLegendDisplay;
    const pendingLegendState = await page.evaluate(() => ({
      display: OCA.Analytics.currentReportData.options.chartoptions?.plugins?.legend?.display,
      unsavedChanges: OCA.Analytics.unsavedChanges,
    }));
    if (pendingLegendState.display !== toggledLegendDisplay) {
      throw new Error('Expected chart legend visibility to be added to the pending chart options');
    }
    if (pendingLegendState.unsavedChanges !== true || !(await page.locator('#saveIcon').isVisible())) {
      throw new Error('Expected the chart legend toggle to trigger the save report button');
    }

    steps.push('configure chart options');
    await openChartOptions(page, 'chart options');
    const initialYAxis = await page.locator('#optionsYAxis0').inputValue();
    const initialChartType = await page.locator('#optionsChartType0').inputValue();
    const initialColor = await page.locator('#optionsColor0').inputValue();
    const initialModel = await getSelectedAnalyticsModel(page);
    await page.locator('#optionsYAxis0').selectOption('secondary');
    await page.locator('#optionsChartType0').selectOption('line');
    await page.locator('#optionsColor0').fill('#cec7e8');
    await setAnalyticsModel(page, '#analyticsModelOpt2');
    if ((await page.locator('#optionsYAxis0').inputValue()) !== 'secondary') {
      throw new Error('Expected unsaved Y axis selection to survive analytics model change');
    }
    await capture('first_chart_options');

    await applyOptions(page);

    steps.push('save reload and validate chart options');
    await page.evaluate(() => {
      OCA.Analytics.chartObject.legend.legendItems = [];
    });
    await saveAndReloadReport(page, reportName);

    if (!(await page.locator('#myChart').isVisible().catch(() => false))) {
      throw new Error('Expected chart to remain visible after saving chart options');
    }
    const savedLegendDisplay = await page.evaluate(() => OCA.Analytics.chartObject.legend.options.display);
    if (savedLegendDisplay !== toggledLegendDisplay) {
      throw new Error('Expected saved chart legend visibility to survive reload');
    }
    await openChartOptions(page, 'chart options validation');
    await capture('saved_chart_options');

    if ((await page.locator('#optionsYAxis0').inputValue()) !== 'secondary') {
      throw new Error('Expected saved Y axis selection to stay on secondary');
    }
    if ((await page.locator('#optionsChartType0').inputValue()) !== 'line') {
      throw new Error('Expected saved chart type to stay on line');
    }
    if ((await page.locator('#optionsColor0').inputValue()).toLowerCase() !== '#cec7e8') {
      throw new Error('Expected saved chart color to stay on #cec7e8');
    }
    if ((await getSelectedAnalyticsModel(page)) !== 'analyticsModelOpt2') {
      throw new Error('Expected saved analytics model to stay on columns');
    }
    await clickFirst(page, ['#analyticsDialogBtnCancel'], 'cancel chart options validation');

    steps.push('persist aggregation function and secondary axis');
    await clickFirst(page, ['#optionsMenuIcon'], 'options menu icon');
    const analysisButton = page.locator('#optionsMenuAnalysis');
    await analysisButton.waitFor({ state: 'visible', timeout: 15000 });
    await analysisButton.hover();
    await page.locator('#aggregateIcon').waitFor({ state: 'visible', timeout: 15000 });
    if (!(await page.locator('#optionsMenuMainReport').isVisible())) {
      throw new Error('Expected the main report menu to stay visible while hovering Analysis');
    }
    await clickFirst(page, ['#aggregateIcon'], 'aggregate chart values');
    const pendingAggregation = await page.evaluate(() => ({
      secondaryAxisVisible: OCA.Analytics.chartObject.options.scales.secondary.display,
      functions: OCA.Analytics.ChartOptions.getGuiState(
        OCA.Analytics.currentReportData.options.chartoptions
      ).aggregationFunctions,
    }));
    if (pendingAggregation.secondaryAxisVisible !== true || pendingAggregation.functions.length === 0) {
      throw new Error(`Expected aggregation to enable the secondary axis and persist its selection: ${JSON.stringify(pendingAggregation)}`);
    }
    if (!(await page.locator('#optionsMenuAnalysis').evaluate(node => node.classList.contains('report-option-active')))) {
      throw new Error('Expected the Analysis menu to display the active-option indicator');
    }
    await saveAndReloadReport(page, reportName);
    const savedAggregation = await page.evaluate(() => ({
      secondaryAxisVisible: OCA.Analytics.chartObject.options.scales.secondary.display,
      functions: OCA.Analytics.ChartOptions.getGuiState(
        OCA.Analytics.currentReportData.options.chartoptions
      ).aggregationFunctions,
      datasets: OCA.Analytics.chartObject.data.datasets.filter(dataset => dataset.analyticsFunction).length,
    }));
    if (savedAggregation.secondaryAxisVisible !== true
      || savedAggregation.functions.length === 0
      || savedAggregation.datasets === 0) {
      throw new Error(`Expected saved aggregation to survive reload: ${JSON.stringify(savedAggregation)}`);
    }
    if (!(await page.locator('#optionsMenuAnalysis').evaluate(node => node.classList.contains('report-option-active')))) {
      throw new Error('Expected the saved aggregation function to retain the Analysis menu indicator');
    }

    steps.push('revert chart options');
    await openChartOptions(page, 'chart options revert');
    await page.locator('#optionsYAxis0').selectOption(initialYAxis);
    await page.locator('#optionsChartType0').selectOption(initialChartType);
    await page.locator('#optionsColor0').fill(initialColor);
    await setAnalyticsModel(page, `#${initialModel}`);
    await applyOptions(page);
    await clickFirst(page, ['#chartLegend'], 'restore chart legend visibility');

    steps.push('save reload and validate original report');
    await saveAndReloadReport(page, reportName);
    const restoredLegendDisplay = await page.evaluate(() => OCA.Analytics.chartObject.legend.options.display);
    if (restoredLegendDisplay !== initialLegendDisplay) {
      throw new Error('Saved chart legend visibility did not return to its original state');
    }
    await openChartOptions(page, 'chart options reverted validation');
    if ((await page.locator('#optionsYAxis0').inputValue()) !== initialYAxis) {
      throw new Error('Saved Y axis selection did not return to its original state');
    }
    if ((await page.locator('#optionsChartType0').inputValue()) !== initialChartType) {
      throw new Error('Saved chart type did not return to its original state');
    }
    if ((await page.locator('#optionsColor0').inputValue()).toLowerCase() !== initialColor.toLowerCase()) {
      throw new Error('Saved chart color did not return to its original state');
    }
    if ((await getSelectedAnalyticsModel(page)) !== initialModel) {
      throw new Error('Saved analytics model did not return to its original state');
    }
    await clickFirst(page, ['#analyticsDialogBtnCancel'], 'cancel reverted chart options validation');

    steps.push('switch to doughnut chart');
    await openReportBasicSettings(page, reportName);
    await clickFirst(page, ['#reportVisualizationSectionHeaderH3'], 'visualization section');
    await page.locator('#sidebarReportChart').selectOption('doughnut');
    await clickFirst(page, ['#sidebarReportUpdateButton'], 'apply doughnut chart');
    await page.waitForFunction(() => OCA.Analytics.chartObject?.config?.type === 'doughnut', null, {timeout: 15000});

    steps.push('save disabled doughnut legend item');
    const doughnutLegendIndex = await page.evaluate(() => {
      const chart = OCA.Analytics.chartObject;
      const legend = chart.legend;
      const item = legend.legendItems.find(item => item.datasetIndex !== -1 && !item.hidden && chart.getDataVisibility(item.index));
      if (!item) throw new Error('Expected a visible doughnut slice to disable');
      legend.options.onClick(null, item, legend);
      if (chart.getDataVisibility(item.index) || !OCA.Analytics.currentReportData.options.dataoptions[item.index]?.hidden) {
        throw new Error('The selected doughnut slice was not disabled before saving');
      }
      return item.index;
    });
    if (!(await page.locator('#saveIcon').isVisible())) {
      throw new Error('Expected a doughnut legend item selection to trigger the save report button');
    }
    await saveAndReloadReport(page, reportName);
    const savedDoughnutLegendState = await page.evaluate((dataIndex) => ({
      dataVisible: OCA.Analytics.chartObject.getDataVisibility(dataIndex),
      legendHidden: OCA.Analytics.chartObject.legend.legendItems
        .find((item) => item.index === dataIndex)?.hidden,
      savedHidden: OCA.Analytics.currentReportData.options.dataoptions[dataIndex]?.hidden,
    }), doughnutLegendIndex);
    if (savedDoughnutLegendState.dataVisible !== false
      || savedDoughnutLegendState.legendHidden !== true
      || savedDoughnutLegendState.savedHidden !== true) {
      throw new Error(`Expected disabled doughnut legend item to survive reload: ${JSON.stringify(savedDoughnutLegendState)}`);
    }

    steps.push('restore doughnut legend item and chart type');
    await page.evaluate((dataIndex) => {
      const legend = OCA.Analytics.chartObject.legend;
      const legendItem = legend.legendItems.find((item) => item.index === dataIndex);
      legend.options.onClick(null, legendItem, legend);
    }, doughnutLegendIndex);
    await saveAndReloadReport(page, reportName);
    if (!(await page.evaluate((dataIndex) => OCA.Analytics.chartObject.getDataVisibility(dataIndex), doughnutLegendIndex))) {
      throw new Error('Expected restored doughnut legend item to stay visible after reload');
    }

    await openReportBasicSettings(page, reportName);
    await clickFirst(page, ['#reportVisualizationSectionHeaderH3'], 'visualization section restore');
    await page.locator('#sidebarReportChart').selectOption(initialReportChart);
    await clickFirst(page, ['#sidebarReportUpdateButton'], 'restore original chart type');
    await page.waitForFunction(chart => OCA.Analytics.currentReportData.options?.chart === chart
      && OCA.Analytics.chartObject?.canvas?.isConnected, initialReportChart, {timeout: 15000});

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
