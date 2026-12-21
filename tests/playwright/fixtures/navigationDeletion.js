/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');
const {launchBrowser} = require('../browser');
const {buildScenarioConfig, buildUniqueName, ensureAnalyticsLoaded, createCapture,
  attachPageIssueListeners, deleteNavigationEntry, ensureNavigationSection} = require('../common');
const {createReportFixture, createGroupFixture, fixtureApi, assertRemoved, closeScenario} = require('./reports');

async function testNavigationDeletion(scriptId, group) {
  const config = buildScenarioConfig(scriptId);
  const browser = await launchBrowser();
  const page = await browser.newPage({viewport: config.viewport});
  const issues = [];
  attachPageIssueListeners(page, issues);
  const capture = createCapture(page, config);
  try {
    await ensureAnalyticsLoaded(page, config);
    const siblingId = await createGroupFixture(page, buildUniqueName('Keep sibling'));
    const name = group ? buildUniqueName('Delete folder', process.env.GROUP_NAME)
      : buildUniqueName('Delete report', process.env.REPORT_NAME);
    const {reportId, datasetId} = group
      ? {reportId: await createGroupFixture(page, name)}
      : await createReportFixture(page, name, {seed: true});
    if (group) await page.reload();
    await ensureNavigationSection(page, 'reports');
    const entry = id => page.locator('#section-reports a[data-id="' + id + '"][data-item_type="report"]');
    await entry(reportId).waitFor();
    await entry(siblingId).waitFor();
    assert.equal(await entry(reportId).getAttribute('data-name'), name);
    await deleteNavigationEntry(page, name, reportId, datasetId);
    await assertRemoved(page, 'report', reportId);
    if (datasetId) await assertRemoved(page, 'dataset', datasetId);
    // The address bar can still point at the deleted report. Reopen navigation from Overview.
    await page.goto(config.baseUrl);
    await page.locator('#ulQuickstart').waitFor();
    await ensureNavigationSection(page, 'reports');
    await entry(siblingId).waitFor({state: 'visible'});
    assert.equal(await entry(reportId).count(), 0);
    assert.equal(Number((await fixtureApi(page, 'report/' + siblingId)).id), siblingId);
    assert.deepEqual(issues, []);
    await capture('deleted');
  } finally {
    await closeScenario(page, browser);
  }
  console.log(JSON.stringify({scriptId, status: 'PASS'}));
}

module.exports = {testNavigationDeletion};
