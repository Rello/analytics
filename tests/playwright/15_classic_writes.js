/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');
const {launchBrowser, assertNoPageErrors} = require('./browser');
const {buildScenarioConfig, buildUniqueName, ensureAnalyticsLoaded} = require('./common');
const {closeScenario, createReportFixture, fixtureApi} = require('./fixtures/reports');

(async () => {
  const config = buildScenarioConfig('15');
  const browser = await launchBrowser();
  const page = await browser.newPage({viewport: config.viewport});
  try {
    await ensureAnalyticsLoaded(page, config);
    const {reportId, datasetId} = await createReportFixture(page, buildUniqueName('Classic API'));
    const write = (operation, payload) => fixtureApi(page, 'api/4.0/data/' + datasetId + '/' + operation, 'POST', payload, 200);
    const version = async () => Number((await fixtureApi(page, 'report/' + reportId)).version);
    const rows = async () => (await fixtureApi(page, 'data/' + reportId)).data
      .map(([region, month, value]) => [region, month, Number(value)]).sort();
    const north = {dimension1: 'North', dimension2: 'May', value: '12'};
    const south = {...north, dimension1: 'South', value: '43'};
    const initialVersion = await version();
    assert.equal((await write('add', {data: [north, south]})).success, true);
    assert.deepEqual(await rows(), [['North', 'May', 12], ['South', 'May', 43]]);
    assert.equal(await version(), initialVersion + 1);
    assert.equal((await write('add', {data: [{...north, value: '24'}]})).success, true);
    const saved = [['North', 'May', 24], ['South', 'May', 43]];
    assert.deepEqual(await rows(), saved);
    const savedVersion = await version();
    assert.equal(savedVersion, initialVersion + 2);

    const match = {option: 'EQ', value: 'North'};
    for (const [operation, payload] of [
      ['add', {data: [{...north, value: 'not numeric'}]}],
      ['delete', {filter: {}}],
      ['delete', {filter: {dimension1: {option: 'LIKE', value: ''}}}],
      ['delete', {filter: {dimension1: match, obsolete: match}}],
    ]) {
      const result = await write(operation, payload);
      assert.equal(result.success, false);
      assert.equal(result.error.code, 9002);
      assert.deepEqual(await rows(), saved);
      assert.equal(await version(), savedVersion);
    }
    const mixed = await write('add', {data: [{...south, value: '47'}, {...north, value: 'not numeric'}]});
    assert.equal(mixed.success, false);
    assert.equal(mixed.error.code, 9002);
    assert.deepEqual(await rows(), [['North', 'May', 24], ['South', 'May', 47]]);
    assert.equal(await version(), savedVersion + 1);
    const result = await write('delete', {filter: {dimension1: match}});
    assert.equal(result.success, true);
    assert.equal(result.delete, 1);
    assert.deepEqual(await rows(), [['South', 'May', 47]]);
    await assertNoPageErrors(page);
  } finally {
    await closeScenario(page, browser);
  }
  console.log('PASS: V4 classic writes, rejections, version and selective deletion');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
