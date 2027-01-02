const assert = require('node:assert/strict');
const {closeScenario, fixtureApi, trackFixture, trackReportCreation} = require('./fixtures/reports');
const {launchBrowser} = require('./browser');
const {
  buildScenarioConfig,
  buildUniqueName,
  createStoredReport,
  ensureAnalyticsLoaded,
  attachPageIssueListeners,
  createCapture,
} = require('./common');

const config = buildScenarioConfig('11');
const reportSubheader = process.env.REPORT_SUBHEADER || 'Subheader %currentDate%';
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

    steps.push('create a new report and dataset with the wizard');
    const reportId = await createStoredReport(page, reportName, reportSubheader);
    await page.locator('#overviewButton').click();
    await page.locator('#newReportButton').waitFor();
    const original = await fixtureApi(page, 'report/' + reportId);
    assert.equal(await page.locator('#section-datasets a[data-item_type="dataset"][data-id="' + original.dataset + '"]').count(), 1);
    await page.locator('#overviewSearch').fill(reportName);
    assert.deepEqual((await page.locator('#overviewResults a').evaluateAll(nodes => nodes.map(a => a.href))).sort(),
      [config.baseUrl + 'd/' + original.dataset, config.baseUrl + 'r/' + reportId]);
    await page.locator('#overviewSearch').clear();
    const folder = await trackFixture(page, 'dataset', await fixtureApi(page, 'dataset/group', 'POST', {parent: 0}));
    steps.push('reuse the new dataset without reloading and keep the original report unchanged');
    await page.locator('#newReportButton').click();
    await page.locator('#newMenuReport').click();
    const titleVariables = page.locator('#wizardNewName + button');
    const owner = page.locator('.analyticsVariables:visible').getByText('%owner%', {exact: true});
    await titleVariables.click();
    assert.equal(await owner.count(), 0);
    await titleVariables.click();
    await page.locator('#wizardNewName').fill(buildUniqueName('Existing dataset'));
    await page.locator('#wizardNext').click();
    await page.locator('#wizardNewTypeStored').click();
    await page.locator('#wizardNewTypeStoredOld').click();
    await page.locator('#wizardNext').click();
    assert.equal(await page.locator('#wizardNewDataset').getAttribute('aria-invalid'), 'true');
    await page.locator('#wizardNewDataset').selectOption(String(original.dataset));
    assert.equal(await page.locator('#wizardNewDataset option[value="' + folder + '"]').count(), 0);
    await page.locator('#wizardPrevious').click();
    await titleVariables.click();
    assert.equal(await owner.count(), 1);
    await titleVariables.click();
    await page.locator('#wizardNext').click();
    await page.locator('#wizardNext').click();
    await page.locator('#chartNone').click();
    const secondId = await trackReportCreation(page, () => page.locator('#wizardNewCreate').click());
    await page.locator('#analyticsWizard').waitFor({state: 'detached'});
    const second = await fixtureApi(page, 'report/' + secondId);
    assert.equal(second.dataset, original.dataset);
    assert.equal(second.visualization, 'table');
    assert.deepEqual(await fixtureApi(page, 'report/' + reportId), original);
    await page.reload();
    const entry = page.locator('#section-reports a[data-item_type="report"][data-id="' + reportId + '"]');
    await entry.waitFor({state: 'attached'});
    if (await entry.getAttribute('data-name') !== reportName) throw new Error('Created report name did not persist');
    await capture('created');

    const result = {
      scriptId: config.scriptId,
      status: issues.length ? 'FAIL' : 'PASS',
      baseUrl: config.baseUrl,
      finalUrl: page.url(),
      reportName,
      reportSubheaderTemplate: reportSubheader,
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
