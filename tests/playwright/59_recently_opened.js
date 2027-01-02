/**
 * SPDX-FileCopyrightText: 2027 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');
const {launchBrowser, assertNoPageErrors} = require('./browser');
const {buildScenarioConfig, createCapture, ensureAnalyticsLoaded, ensureNavigationSection, waitForIdle} = require('./common');
const {cleanupFixtures, createGroupFixture, createReportFixture, fixtureApi, trackFixture} = require('./fixtures/reports');

const config = buildScenarioConfig('59');
assert.equal(config.baseUrl, process.env.ANALYTICS_ISOLATED_URL, 'Use ./tests/run-playwright.sh 59 with a disposable server');
const recent = page => fixtureApi(page, 'recent');

(async () => {
    const browser = await launchBrowser();
    const owner = await browser.newPage({viewport: config.viewport});
    const reader = await browser.newPage({viewport: config.viewport});
    const links = owner.locator('#analytics-recent-list a');
    const overview = async page => {
        await page.locator('#overviewButton').click();
        await waitForIdle(page);
    };
    try {
        await ensureAnalyticsLoaded(reader, config);
        await ensureAnalyticsLoaded(owner, {...config, user: 'policyuser'});
        await overview(reader);
        assert.deepEqual(await recent(reader), [], 'The automatic first-start demo is not a user open');
        assert.ok(await reader.locator('#analytics-recent').isHidden());
        const group = await createGroupFixture(owner, 'Folder');
        const panorama = await trackFixture(owner, 'panorama', await fixtureApi(owner, 'panorama', 'POST', {type: 1, parent: 0}));
        const {reportId, datasetId} = await createReportFixture(owner, 'Sales', {seed: true});
        const report = {item_type: 'report', id: reportId, name: 'Sales'};
        const dataset = {item_type: 'dataset', id: datasetId, name: 'Sales'};
        const board = {item_type: 'panorama', id: panorama, name: 'Results'};
        assert.deepEqual(await recent(owner), [report], 'A direct link records a report open');
        const headers = await owner.evaluate(() => ({requesttoken: OC.requestToken}));
        const before = await recent(owner);
        const rejected = await owner.request.post(config.baseUrl + 'recent', {headers, data: {itemType: 'report', id: group}});
        assert.equal(rejected.status(), 404);
        assert.deepEqual(await recent(owner), before);
        await fixtureApi(owner, 'panorama/' + panorama, 'PUT', {
            name: board.name, type: 1, parent: 0, filters: [],
            pages: [{name: 'Overview', layoutId: 5, reports: [{type: 0, value: reportId}]}],
        });
        await fixtureApi(owner, 'favorite/' + reportId, 'POST', {favorite: 'true'});
        await ensureNavigationSection(owner, 'datasets');
        await owner.locator('#section-datasets a[data-item_type="dataset"][data-id="' + datasetId + '"]').click();
        await owner.locator('#tabHeaderDataset').waitFor();
        await waitForIdle(owner);
        await owner.goto(config.baseUrl + 'pa/' + panorama);
        await owner.locator('canvas#myWidget0-0').waitFor();
        await overview(owner);
        await owner.locator('#analyticsWidgetItem-report-' + reportId + ' a').waitFor();
        assert.deepEqual(await recent(owner), [board, dataset, report], 'Embedded and favorite data reads leave the order unchanged');
        assert.deepEqual(await links.locator('.analytics-overview-type').allTextContents(), ['Panorama', 'Dataset', 'Report']);
        assert.deepEqual(await links.evaluateAll(nodes => nodes.map(a => a.href)),
            ['pa/' + panorama, 'd/' + datasetId, 'r/' + reportId].map(path => config.baseUrl + path));
        await links.nth(2).click();
        await owner.locator('#reportHeader').filter({hasText: 'Sales'}).waitFor();
        await fixtureApi(owner, 'report/' + reportId + '/rename', 'PUT', {name: 'Revenue'});
        report.name = 'Revenue';
        await overview(owner);
        assert.equal(await links.first().locator('.analytics-overview-name').innerText(), report.name);
        await owner.reload();
        await links.first().waitFor();
        assert.deepEqual(await recent(owner), [report, board, dataset]);
        assert.equal(await links.getByText('Revenue', {exact: true}).count(), 1);
        await createCapture(owner, config)('recent');

        assert.deepEqual(await recent(reader), []);
        await fixtureApi(owner, 'share', 'POST', {item_type: 'report', item_source: reportId, type: 0, user: config.user});
        await fixtureApi(owner, 'share', 'POST', {item_type: 'report', item_source: reportId, type: 3, user: ''});
        const [share, publicLink] = await fixtureApi(owner, 'share/report/' + reportId);
        await reader.goto(config.baseUrl + 'p/' + publicLink.token);
        await reader.locator('#reportHeader').filter({hasText: 'Revenue'}).waitFor();
        await waitForIdle(reader);
        assert.deepEqual(await recent(reader), [], 'Visiting a public link does not change history');
        await reader.goto(config.baseUrl + 'r/' + reportId);
        await reader.locator('#reportHeader').filter({hasText: 'Revenue'}).waitFor();
        await waitForIdle(reader);
        assert.deepEqual(await recent(reader), [report]);
        await fixtureApi(owner, 'share/' + share.id, 'DELETE');
        await overview(reader);
        assert.equal(await reader.locator('#analytics-recent-list').getByText('Revenue', {exact: true}).count(), 0);
        assert.deepEqual(await recent(reader), []);

        await cleanupFixtures(owner);
        await overview(owner);
        assert.deepEqual(await recent(owner), []);
        assert.ok(await owner.locator('#analytics-recent').isHidden());
        await Promise.all([owner, reader].map(assertNoPageErrors));
        console.log('PASS: recent links, order, renames, per-user history, revoked shares and deleted entries');
    } catch (error) {
        await createCapture(reader, config)('failure_state');
        await createCapture(owner, config)('failure');
        throw error;
    } finally {
        try {
            await cleanupFixtures(owner);
        } finally {
            await browser.close();
        }
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
