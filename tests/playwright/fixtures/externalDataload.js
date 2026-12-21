/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');
const {createReportFixture, fixtureApi} = require('./reports');
const {createDataloadEntry, deleteCurrentDataloadEntry, openReportAutomationTab, selectDataloadSource} = require('../common');

async function createExternalDataload(page, reportName, source) {
  const {reportId, datasetId} = await createReportFixture(page, reportName, {seed: true});
  await openReportAutomationTab(page, reportName, {reportId, datasetId});
  await page.waitForFunction(() => OCA.Analytics.Datasource.registeredDatasourceLoading === false);
  await selectDataloadSource(page, source);
  const dataloadId = await createDataloadEntry(page);
  const jobs = async () => (await fixtureApi(page, 'dataload?datasetId=' + datasetId)).dataloads;
  assert.deepEqual((await jobs()).map(job => Number(job.id)), [dataloadId]);

  return () => deleteCurrentDataloadEntry(page, datasetId, dataloadId);
}

module.exports = {createExternalDataload};
