/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');
const {launchBrowser, assertNoPageErrors} = require('./browser');
const { buildScenarioConfig, deleteNavigationEntry, ensureAnalyticsLoaded, ensureNavigationSection } = require('./common');

const config = buildScenarioConfig('93');

(async () => {
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: config.viewport });
  try {
    const reports = [
      { id: 1, type: 0, parent: 0, name: 'Folder' },
      { id: 2, type: 3, parent: 1, name: 'Live', favorite: 1 },
      { id: 3, type: 2, parent: 1, name: 'Stored', dataset: 5 },
      { id: 4, type: 3, parent: 1, name: 'Sibling' },
    ].map(report => ({ ...report, item_type: 'report' }));
    const datasets = [{ id: 5, type: 2, parent: 0, item_type: 'dataset', name: 'Source' }];
    await page.route('**/apps/analytics/report', route => route.fulfill({ json: reports }));
    await page.route('**/apps/analytics/dataset', route => route.fulfill({ json: datasets }));
    await page.route('**/apps/analytics/panorama', route => route.fulfill({ json: [] }));
    await page.route('**/apps/analytics/**', route => {
      if (route.request().method() !== 'DELETE') return route.fallback();
      const path = new URL(route.request().url()).pathname;
      return route.fulfill({ json: path.endsWith('/report/3') ? 5 : 'true' });
    });

    await ensureAnalyticsLoaded(page, config);
    await ensureNavigationSection(page, 'reports');
    await page.locator('#section-reports a[data-name="Folder"]').click();
    const sibling = await page.locator('#section-reports a[data-name="Sibling"]').elementHandle();
    assert.ok(await sibling.isVisible());
    assert.equal(await page.locator('#section-favorites a[data-name="Live"]').count(), 1);
    const source = page.locator('#section-datasets a[data-name="Source"]');
    assert.equal(await source.count(), 1);

    await deleteNavigationEntry(page, 'Live', 2);
    assert.equal(await page.locator('#navigationDatasets a[data-name="Live"]').count(), 0);
    assert.ok(await sibling.isVisible(), 'Deleting a report should keep its original sibling visible');

    await deleteNavigationEntry(page, 'Stored', 3, 5);
    assert.equal(await source.count(), 0);
    assert.ok(await sibling.isVisible(), 'Deleting the linked dataset should preserve the same folder and rows');
    await page.locator('#overviewButton').click();
    assert.equal(await page.locator('#navigationDatasets li.collapsible.open').count(), 0);
    await assertNoPageErrors(page);
    console.log('PASS: navigation after report and linked dataset deletion');
  } finally {
    await browser.close();
  }
})();
