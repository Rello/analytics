/**
 * SPDX-FileCopyrightText: 2027 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');
const {launchBrowser, assertNoPageErrors} = require('./browser');
const {buildScenarioConfig, ensureAnalyticsLoaded} = require('./common');
const {cleanupFixtures, createGroupFixture, createReportFixture, fixtureApi, trackFixture} = require('./fixtures/reports');

const config = buildScenarioConfig('61');
assert.equal(config.baseUrl, process.env.ANALYTICS_ISOLATED_URL, 'Use ./tests/run-playwright.sh 61 with a disposable server');

async function search(page, provider = 'analytics', term = 'qUARTz') {
    const url = new URL('/ocs/v2.php/search/providers/' + provider + '/search', config.baseUrl);
    const headers = await page.evaluate(() => Object.fromEntries(OCA.Analytics.headers()));
    const response = await page.request.get(url.href, {headers, params: {term, format: 'json'}});
    assert.equal(response.status(), 200);
    const {ocs} = await response.json();
    assert.equal(ocs.meta.status, 'ok');
    return ocs.data.entries.map(entry => entry.resourceUrl);
}

(async () => {
    const browser = await launchBrowser();
    const owner = await browser.newPage();
    const reader = await browser.newPage();
    const share = (item_type, item_source, type, user) =>
        fixtureApi(owner, 'share', 'POST', {item_type, item_source, type, user});
    try {
        await ensureAnalyticsLoaded(owner, {...config, user: 'policyuser'});
        await ensureAnalyticsLoaded(reader, config);
        const folder = await createGroupFixture(owner, 'Finance');
        const {reportId} = await createReportFixture(owner, 'Quartz sales');
        await fixtureApi(owner, 'report/' + reportId + '/group', 'POST', {groupId: folder});
        const panorama = await trackFixture(owner, 'panorama', await fixtureApi(owner, 'panorama', 'POST', {type: 1, parent: 0}));
        await fixtureApi(owner, 'panorama/' + panorama, 'PUT', {
            name: 'Quartz overview', type: 1, parent: 0,
            pages: [{name: 'Overview', layoutId: 5, reports: [{type: 0, value: reportId}]}],
        });
        const reportUrl = config.baseUrl + 'r/' + reportId;
        const panoramaUrl = config.baseUrl + 'pa/' + panorama;
        assert.deepEqual(await search(owner), [reportUrl, panoramaUrl]);
        await share('report', reportId, 3, '');
        assert.deepEqual(await search(reader), [], 'A public link alone does not grant search visibility');
        await share('panorama', panorama, 1, 'admin');
        assert.deepEqual(await search(reader), [panoramaUrl], 'Group share does not expose the embedded report');
        await share('report', reportId, 0, config.user);
        assert.deepEqual(await search(reader), [reportUrl, panoramaUrl]);
        await share('report', folder, 1, 'admin');
        assert.deepEqual(await search(reader), [reportUrl, panoramaUrl], 'Overlapping shares appear once');
        const direct = (await fixtureApi(owner, 'share/report/' + reportId)).find(s => Number(s.type) === 0);
        await fixtureApi(owner, 'share/' + direct.id, 'DELETE');
        assert.deepEqual(await search(reader, 'analytics-reference'), [
            reportUrl, reportUrl + '/content', reportUrl + '/chart', reportUrl + '/table',
            panoramaUrl, panoramaUrl + '/content',
        ], 'A shared folder grants the existing picker modes even when its own name does not match');
        assert.deepEqual(await search(reader, 'analytics', 'quartz s'), [reportUrl]);
        const [inherited] = await fixtureApi(owner, 'share/report/' + folder);
        await fixtureApi(owner, 'share/' + inherited.id, 'DELETE');
        assert.deepEqual(await search(reader), [panoramaUrl], 'Revoked shares disappear');

        // Only the reader belongs to the admin group on this disposable server.
        const restricted = await trackFixture(reader, 'panorama', await fixtureApi(reader, 'panorama', 'POST', {type: 1, parent: 0}));
        await fixtureApi(reader, 'panorama/' + restricted + '/rename', 'PUT', {name: 'Quartz private'});
        await fixtureApi(reader, 'share', 'POST', {item_type: 'panorama', item_source: restricted, type: 1, user: 'admin'});
        const restrictedUrl = config.baseUrl + 'pa/' + restricted;
        assert.deepEqual(await search(reader), [restrictedUrl, panoramaUrl], 'An owned item shared with your group appears once');
        assert.deepEqual(await search(owner, 'analytics', 'quartz private'), [], 'Non-members cannot find the group share');
        await fixtureApi(reader, 'share', 'POST', {item_type: 'panorama', item_source: restricted, type: 0, user: 'policyuser'});
        assert.deepEqual(await search(owner, 'analytics', 'quartz private'), [restrictedUrl]);
        await Promise.all([owner, reader].map(assertNoPageErrors));
        console.log('PASS: shared report and panorama visibility in global search and Smart Picker');
    } finally {
        try {
            await Promise.all([owner, reader].map(cleanupFixtures));
        } finally {
            await browser.close();
        }
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
