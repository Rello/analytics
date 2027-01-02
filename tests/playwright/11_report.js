const {closeScenario} = require('./fixtures/reports');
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
