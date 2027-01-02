/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');
const {launchBrowser, assertNoPageErrors} = require('./browser');
const {buildScenarioConfig, createCapture, ensureAnalyticsLoaded} = require('./common');
const {createGroupFixture, createReportFixture, fixtureApi, trackFixture, cleanupFixtures} = require('./fixtures/reports');

const config = buildScenarioConfig('58');
assert.equal(config.baseUrl, process.env.ANALYTICS_ISOLATED_URL, 'Use ./tests/run-playwright.sh 58 with a disposable server');

(async () => {
    const browser = await launchBrowser();
    const admin = await browser.newPage({viewport: config.viewport});
    const user = await browser.newPage({viewport: config.viewport});
    try {
        await ensureAnalyticsLoaded(admin, config);
        await ensureAnalyticsLoaded(user, {...config, user: 'policyuser'});
        const headers = await user.evaluate(() => ({requesttoken: OC.requestToken}));
        const endpoint = config.baseUrl + 'admin/usage';
        for (const url of [endpoint, endpoint + '/datasets']) {
            assert.equal((await user.request.get(url, {headers})).status(), 403);
        }
        const before = await fixtureApi(admin, 'admin/usage');
        const {datasetId} = await createReportFixture(user, 'Sales', {seed: true});
        await createGroupFixture(user, 'Folder');
        await trackFixture(user, 'panorama', await fixtureApi(user, 'panorama', 'POST', {type: 1, parent: 0}));
        const report = {name: 'Second report', subheader: '', parent: 0, visualization: 'table',
            chart: 'column', dimension1: '', dimension2: '', value: ''};
        await trackFixture(user, 'report', await fixtureApi(user, 'report', 'POST', {
            ...report, type: 2, dataset: datasetId, link: '{}',
        }));
        const link = JSON.stringify({link: '/private-source.csv', hasHeader: 'true'});
        await trackFixture(user, 'report', await fixtureApi(user, 'report', 'POST', {
            ...report, name: 'Live', type: 1, dataset: 0, link,
        }));
        const {id} = await fixtureApi(user, 'dataload', 'POST', {datasetId, datasourceId: 1});
        await fixtureApi(user, 'dataload/' + id, 'PUT', {name: 'Import', option: link, schedule: 'h'});
        const manual = await fixtureApi(user, 'dataload', 'POST', {datasetId, datasourceId: 1});
        await fixtureApi(user, 'dataload/' + manual.id, 'PUT', {name: 'Manual', option: link, schedule: ''});
        await fixtureApi(user, 'dataload', 'POST', {datasetId, datasourceId: 0});

        const flexible = await fixtureApi(user, 'dataset/flexible', 'POST', {name: 'Regions', columns: [
            {name: 'Region', type: 'text', role: 'dimension'}, {name: 'Revenue', type: 'decimal', role: 'measure'},
        ]});
        await trackFixture(user, 'dataset', flexible.id);
        await fixtureApi(user, 'dataset/' + flexible.id + '/records', 'POST', {
            schemaVersion: flexible.schemaVersion,
            records: [{values: {[flexible.columns[0].ref]: 'Private region', [flexible.columns[1].ref]: '12.5'}}],
        });
        await trackFixture(user, 'dataset', await fixtureApi(user, 'dataset', 'POST', {
            name: 'Empty', dimension1: 'A', dimension2: 'B', value: 'Count',
        }));

        let scans = 0;
        admin.on('request', request => { if (request.url() === endpoint + '/datasets') scans++; });
        const overview = admin.waitForResponse(response => response.url() === endpoint);
        await admin.goto(new URL('/settings/admin/analytics', config.baseUrl).href);
        const data = await (await overview).json();
        assert.equal(data.reports, before.reports + 3);
        assert.equal(data.storedReports, before.storedReports + 2);
        assert.equal(data.panoramas, before.panoramas + 1);
        assert.equal(data.datasets, before.datasets + 3);
        const {icon, ...csv} = data.sources.find(s => s.id === 1);
        assert.ok(icon.endsWith('/img/datasources/localcsv.svg'));
        assert.deepEqual(csv, {id: 1, name: 'Nextcloud Files: CSV', live: 1, imports: 2, scheduled: 1});
        assert.ok(!data.sources.some(s => s.id === 0 || s.id === 2));
        assert.ok(!JSON.stringify(data).includes('private-source'));
        const ui = admin.locator('#analytics-admin-usage');
        await ui.locator('dl').waitFor();
        const sourceRows = ui.locator('#analytics-usage-overview tbody tr');
        const csvRow = sourceRows.filter({hasText: csv.name});
        assert.deepEqual(await csvRow.locator('td').allTextContents(), [csv.name, '1', '2', '1']);
        const csvIcon = csvRow.locator('td:first-child .analyticsDatasourceIcon[aria-hidden="true"]');
        assert.ok((await csvIcon.evaluate(el => getComputedStyle(el).maskImage)).includes(icon));
        assert.deepEqual(await ui.locator('[data-total]').allTextContents(), [data.reports, data.panoramas, data.datasets].map(String));
        const breakdown = ui.locator('[data-total="reports"] + #analytics-report-breakdown');
        assert.equal(await breakdown.innerText(), (data.reports - data.storedReports) + ' live · ' + data.storedReports + ' using stored data');
        assert.equal(scans, 0);
        const details = admin.waitForResponse(response => response.url() === endpoint + '/datasets');
        await ui.locator('summary').click();
        const {datasets, unmatchedRecords} = await (await details).json();
        assert.equal(unmatchedRecords, 0);
        assert.ok(datasets.every(item => item.ownerStatus === 'found'));
        assert.ok(!JSON.stringify(datasets).includes('Private region'));
        assert.ok(datasets.every((row, i) => !i || row.records <= datasets[i - 1].records));
        const rows = ui.locator('details tbody tr');
        await rows.first().waitFor();
        const notice = ui.locator('details .analyticsPolicyNotice');
        assert.ok(await notice.isHidden());
        assert.equal(await ui.locator('details th').last().innerText(), 'Action');
        assert.ok(await ui.locator('table').evaluateAll(tables => tables.every(table => table.clientWidth > 800)));
        assert.equal(await rows.first().locator('td').nth(4).evaluate(cell => getComputedStyle(cell).whiteSpace), 'nowrap');
        for (const [name, records, reports] of [['Sales', 4, 2], ['Regions', 1, 0], ['Empty', 0, 0]]) {
            const cells = await rows.filter({has: admin.getByText(name, {exact: true})}).locator('td').allTextContents();
            assert.deepEqual(cells.slice(0, 4), [name, 'policyuser', String(records), String(reports)]);
            assert.equal(cells[4] === '—', records === 0);
            assert.equal(cells[5], '');
        }
        await ui.evaluate(section => section.scrollIntoView({block: 'start'}));
        await createCapture(admin, config)('usage');
        await admin.setViewportSize({width: 320, height: 720});
        await ui.evaluate(section => section.scrollIntoView({block: 'start'}));
        // Wait for the navigation drawer to slide away after resizing.
        await ui.locator('dl').click({trial: true, position: {x: 2, y: 30}});
        await admin.evaluate(() => Promise.allSettled(document.getAnimations()
            .filter(animation => animation instanceof CSSTransition).map(animation => animation.finished)));
        assert.ok(await breakdown.evaluate(el => el.closest('dd').clientWidth >= el.scrollWidth));
        await createCapture(admin, config)('usage_mobile');
        assert.ok(await ui.evaluate(section => section.scrollWidth <= section.clientWidth));
        await admin.setViewportSize(config.viewport);
        // Older usage responses omit the icon, even when the provider is no longer installed.
        await admin.route(endpoint, route => route.fulfill({json: {...data, sources: [{...csv, id: 99, name: null}]}}));
        await admin.route(endpoint + '/datasets', route => route.fulfill({json: {
            datasets: [{...datasets[0], records: 5, ownerStatus: 'missing'}, {...datasets[1], records: 1, ownerStatus: 'unknown'}],
            unmatchedRecords: 2,
        }}));
        await admin.reload();
        const unknown = sourceRows.getByText('Unknown source #99', {exact: true});
        assert.match(await unknown.locator('.analyticsDatasourceIcon').evaluate(el => getComputedStyle(el).maskImage), /\/dataset\.svg/);
        await ui.locator('summary').click();
        await notice.waitFor();
        assert.match(await notice.innerText(), /Records without a matching dataset \(2\)/);
        assert.match(await notice.innerText(), /Datasets whose owner was not found \(1\)/);
        assert.match(await notice.innerText(), /could not be checked/);
        assert.match(await notice.innerText(), /Please contact support\.$/);
        assert.equal(await ui.locator('details p').innerText(), 'Total records (8)');
        assert.deepEqual(await rows.locator('.analyticsOwnerWarning').allTextContents(), ['Owner not found', 'Owner check unavailable']);
        await ui.evaluate(section => section.scrollIntoView({block: 'start'}));
        await createCapture(admin, config)('storage_warnings');
        await Promise.all([admin, user].map(assertNoPageErrors));
        console.log('PASS: admin usage, access, folders, import counts, linked reports and both storage modes');
    } catch (error) {
        await createCapture(admin, config)('failure');
        throw error;
    } finally {
        try {
            await cleanupFixtures(user);
        } finally {
            await browser.close();
        }
    }
})().catch(error => { console.error(error); process.exit(1); });
