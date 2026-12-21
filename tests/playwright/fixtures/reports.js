/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');

// One ownership list per authenticated page. Record each creation before the next
// operation can fail. The session request client still works after a UI failure.
const sessions = new WeakMap();

async function session(page) {
  if (!sessions.has(page)) {
    const {base, headers} = await page.evaluate(() => ({
      base: new URL(OC.generateUrl('apps/analytics/'), location.href).href,
      headers: Object.fromEntries(OCA.Analytics.headers()),
    }));
    sessions.set(page, {base, headers, ids: new Set()});
  }
  return sessions.get(page);
}

async function fixtureApi(page, path, method = 'GET', data, expectedStatus) {
  const {base, headers} = await session(page);
  const response = await page.request.fetch(base + path, {headers, method, data, maxRedirects: 0});
  assert.ok(response.ok(), method + ' ' + path + ' returned HTTP ' + response.status());
  if (expectedStatus !== undefined) assert.equal(response.status(), expectedStatus);
  return response.json();
}

async function trackFixture(page, resource, id) {
  assert.ok(['report', 'dataset', 'panorama'].includes(resource));
  assert.ok(['number', 'string'].includes(typeof id) && /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)),
    'Invalid created ' + resource + ' ID');
  (await session(page)).ids.add(resource + '/' + Number(id));
  return Number(id);
}

async function assertRemoved(page, resource, id) {
  const {ids} = await session(page);
  assert.ok(ids.has(resource + '/' + id), 'Expected a test-owned ' + resource);
  const items = await fixtureApi(page, resource);
  assert.equal(items.some(item => Number(item.id) === id), false, resource + ' still exists after deletion');
  ids.delete(resource + '/' + id);
}

async function cleanupFixtures(page) {
  const state = sessions.get(page);
  if (!state) return;
  const failures = [];
  // Delete reports before their datasets, including reports created through the UI.
  const paths = [...state.ids].reverse().sort((a, b) => a.startsWith('dataset/') - b.startsWith('dataset/'));
  for (const path of paths) {
    try {
      const result = await fixtureApi(page, path, 'DELETE');
      assert.ok(result === true || result === 'true' || Number(result) > 0, 'Could not remove ' + path);
      state.ids.delete(path);
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length) throw new AggregateError(failures, 'Fixture cleanup failed');
}

async function createGroupFixture(page, name) {
  const group = await fixtureApi(page, 'report', 'POST', {
    name, subheader: '', type: 0, parent: 0, dataset: 0, link: '{}',
    visualization: 'table', chart: 'column', dimension1: '', dimension2: '', value: '',
  });
  return trackFixture(page, 'report', group);
}

async function createReportFixture(page, name, {seed = false, subheader = '', rows = [
  ['Dimension 1', 'Dimension 2', '1.1'],
  ['Dimension 11', 'Threshold Test', '2'],
  ['komma, string', '123', '1'],
  ['Top N', 'Dimension 2', '5'],
]} = {}) {
  const datasetId = await trackFixture(page, 'dataset', await fixtureApi(page, 'dataset', 'POST', {
    name, dimension1: 'Column 1', dimension2: 'Column 2', value: 'Value',
  }));
  const reportId = await trackFixture(page, 'report', await fixtureApi(page, 'report', 'POST', {
    name, subheader, parent: 0, type: 2, dataset: datasetId, link: '{}',
    visualization: 'ct', chart: 'column', dimension1: '', dimension2: '', value: '',
  }));
  if (seed) {
    for (const [dimension1, dimension2, value] of rows) {
      const result = await fixtureApi(page, 'data/' + datasetId, 'PUT', {
        dimension1, dimension2, value, isDataset: true,
      });
      assert.deepEqual([result.insert, result.update, result.error], [1, 0, 0]);
    }
  }
  await page.goto((await session(page)).base + 'r/' + reportId, {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(id => Number(window.OCA?.Analytics?.currentReportData?.options?.id) === id, reportId);
  await page.locator('#app-splash-screen').waitFor({state: 'hidden'});
  if (seed) {
    await page.waitForFunction(count => document.querySelectorAll('#tableContainer tbody tr').length === count, rows.length);
  }
  return {reportId, datasetId};
}

// Register the ID from the matching create response, never from a matching name.
async function trackReportCreation(page, action, {stored = false} = {}) {
  const {base} = await session(page);
  const [reportId] = await Promise.all([
    page.waitForResponse(r => r.url() === base + 'report' && r.request().method() === 'POST').then(async response => {
      assert.ok(response.ok(), 'Report creation failed, HTTP ' + response.status());
      const id = await trackFixture(page, 'report', await response.json());
      if (stored) {
        assert.equal(Number(response.request().postDataJSON().dataset), 0, 'Expected a new dataset');
        const report = await fixtureApi(page, 'report/' + id);
        await trackFixture(page, 'dataset', report.dataset);
      }
      return id;
    }),
    action(),
  ]);
  return reportId;
}

async function closeScenario(page, browser) {
  try {
    await cleanupFixtures(page);
  } finally {
    await browser.close();
  }
}

module.exports = {assertRemoved, closeScenario, createReportFixture, createGroupFixture, trackReportCreation, trackFixture, cleanupFixtures, fixtureApi};
