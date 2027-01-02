/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {launchBrowser, assertNoPageErrors} = require('./browser');
const {buildScenarioConfig, createCapture, ensureAnalyticsLoaded, openReportAutomationTab, openDataloadEntry, openReportBasicSettings} = require('./common');
const {createReportFixture, fixtureApi, trackFixture, cleanupFixtures} = require('./fixtures/reports');
const {uploadFileFixture, deleteFileFixture} = require('./fixtures/files');

const config = buildScenarioConfig('57');
assert.equal(config.baseUrl, process.env.ANALYTICS_ISOLATED_URL, 'Use ./tests/run-playwright.sh 57 with a disposable server');
const endpoint = config.baseUrl + 'admin/datasources';

async function openPicker(page) {
    await page.locator('#newReportButton').click();
    await page.locator('#newMenuReport').click();
    await page.locator('#wizardNext').click();
    await page.locator('#wizardNewTypeRealtime').click();
    await page.locator('#wizardNewDatasource option[value="4"]').waitFor({state: 'attached'});
    return page.locator('#wizardNewDatasource option[value="1"]');
}

async function save(ui) {
    const admin = ui.page();
    const [response] = await Promise.all([
        admin.waitForResponse(r => r.url() === endpoint && r.request().method() === 'PUT'),
        ui.locator('button[type="submit"]').click(),
    ]);
    assert.equal(response.status(), 200, await response.text());
    await ui.locator('#analytics-policy-status').getByText('Data source settings saved.').waitFor();
    return response.json();
}

(async () => {
    const browser = await launchBrowser();
    const admin = await browser.newPage({viewport: config.viewport});
    const user = await browser.newPage({viewport: config.viewport});
    const visitor = await browser.newPage();
    let file;
    try {
        await ensureAnalyticsLoaded(admin, config);
        await ensureAnalyticsLoaded(user, {...config, user: 'policyuser'});
        const headers = await user.evaluate(() => ({requesttoken: OC.requestToken}));
        const adminHeaders = await admin.evaluate(() => ({requesttoken: OC.requestToken}));
        const all = {mode: 'all', allowed: []};
        const read = async () => (await admin.request.get(endpoint, {headers: adminHeaders})).json();
        const initial = await read();
        assert.deepEqual(initial.legacy, [3]);
        const github = initial.sources.find(source => source.id === 3);
        assert.equal(github.allowed, false);
        assert.ok(github.icon.endsWith('/img/datasources/github.svg'));
        const restricted = await fixtureApi(user, 'datasource/own');
        assert.ok(!restricted.icons[3]);
        assert.deepEqual(Object.keys(restricted.icons), Object.keys(restricted.datasources));
        assert.equal((await user.request.get(endpoint, {headers})).status(), 403);
        assert.equal((await user.request.put(endpoint, {headers, data: all})).status(), 403);
        assert.equal((await admin.request.put(endpoint, {data: all})).status(), 412);
        const stale = {mode: 'review', allowed: [{id: 1, class: 'Changed'}]};
        assert.equal((await admin.request.put(endpoint, {headers: adminHeaders, data: stale})).status(), 409);

        await admin.goto(new URL('/settings/admin/analytics', config.baseUrl).href);
        const ui = admin.locator('#analytics-admin-datasources');
        await ui.locator('form').waitFor();
        assert.equal(await admin.evaluate(source => OCA.Analytics.Datasource.getIcon(source), github), github.icon);
        const count = ui.locator('#analytics-count');
        const options = ui.locator('#analytics-review-options');
        const total = initial.sources.length;
        assert.ok(await options.isVisible());
        assert.equal(await options.locator('label .analyticsDatasourceIcon[aria-hidden="true"]').count(), total);
        const githubLabel = options.locator('label[for="analytics-source-3"]');
        assert.equal(await githubLabel.textContent(), github.name);
        assert.ok((await githubLabel.locator('.analyticsDatasourceIcon').evaluate(el => getComputedStyle(el).maskImage)).includes(github.icon));
        assert.equal(await count.innerText(), (total - 1) + ' of ' + total + ' selected');
        await admin.setViewportSize({width: 320, height: 720});
        assert.ok(await ui.evaluate(section => section.scrollWidth <= section.clientWidth));
        await admin.setViewportSize(config.viewport);
        await ui.locator('label[for="analytics-all"]').click();
        assert.ok(await options.isHidden());
        assert.ok(await ui.locator('#analytics-lifted').isVisible());
        assert.match(await ui.locator('#analytics-lifted').innerText(), /GitHub/);
        await ui.getByRole('button', {name: 'Cancel'}).click();
        assert.ok(await options.isVisible());
        assert.equal(await ui.locator('#analytics-sources input:enabled').count(), total);
        assert.equal(await ui.locator('#analytics-source-3').isChecked(), false);
        assert.deepEqual(await read(), initial);
        await ui.locator('label[for="analytics-all"]').click();
        assert.deepEqual((await save(ui)).legacy, []);
        await admin.reload();
        await ui.locator('form').waitFor();
        assert.ok(await ui.locator('#analytics-all').isChecked());
        assert.ok(await options.isHidden());
        await createCapture(admin, config)('enable_all');
        const enabled = await fixtureApi(user, 'datasource/own');
        assert.ok(enabled.datasources[3]);
        assert.equal(enabled.icons[3], github.icon);
        for (const path of Object.values(enabled.icons)) {
            assert.ok(path.includes('/img/datasources/'), path);
            const image = await user.request.get(new URL(path, config.baseUrl).href);
            assert.equal(image.status(), 200, path);
            assert.match(image.headers()['content-type'], /^image\/svg\+xml/);
        }

        const {reportId, datasetId} = await createReportFixture(user, 'Stored', {seed: true});
        const stored = await fixtureApi(user, 'data/' + reportId);
        const filename = randomUUID() + '.csv';
        file = await uploadFileFixture(user, filename, 'City,Region,Count\nBerlin,East,7', 'text/csv');
        const link = JSON.stringify({link: '/' + filename, hasHeader: 'true'});
        const live = await trackFixture(user, 'report', await fixtureApi(user, 'report', 'POST', {
            name: 'Live', subheader: '', parent: 0, type: 1, dataset: 0, link, visualization: 'table',
            chart: 'column', dimension1: '', dimension2: '', value: '',
        }));
        await fixtureApi(user, 'favorite/' + live, 'POST', {favorite: 'true'});
        const definition = await fixtureApi(user, 'report/' + live);
        const liveUrl = config.baseUrl + 'data/' + live;
        const original = await user.request.get(liveUrl, {headers});
        assert.equal((await original.json()).data[0][0], 'Berlin');
        const etag = original.headers().etag;
        assert.ok(etag);
        const cached = () => user.request.get(liveUrl, {headers: {...headers, 'If-None-Match': etag}});
        assert.equal((await cached()).status(), 304);
        await fixtureApi(user, 'share', 'POST', {item_type: 'report', item_source: live, type: 3, user: ''});
        const [share] = await fixtureApi(user, 'share/report/' + live);
        await visitor.goto(config.baseUrl + 'p/' + share.token);
        await visitor.locator('#tableContainer').getByText('Berlin').waitFor();
        const {id} = await fixtureApi(user, 'dataload', 'POST', {datasetId, datasourceId: 1});
        await fixtureApi(user, 'dataload/' + id, 'PUT', {name: 'Scheduled', option: link, schedule: 'h'});
        const loads = () => fixtureApi(user, 'dataload?datasetId=' + datasetId);
        const before = await loads();
        assert.equal(before.dataloads[0].schedule, 'h');
        await user.locator('#overviewButton').click();
        const picker = await openPicker(user);
        assert.equal(await picker.count(), 1);
        assert.equal(await user.evaluate(() => OCA.Analytics.Datasource.getIcon(3)), github.icon);
        await user.locator('#wizardNewDatasource').selectOption('1');
        await user.locator('#dataSourceOptions #link').fill('/' + filename);

        await ui.locator('label[for="analytics-review"]').click();
        assert.ok(await options.isVisible());
        assert.equal(await ui.locator('#analytics-sources input:enabled:checked').count(), total);
        assert.equal(await count.innerText(), total + ' of ' + total + ' selected');
        await ui.locator('label[for="analytics-source-1"] .analyticsDatasourceIcon').click();
        await ui.locator('label[for="analytics-all"]').click();
        assert.ok(await options.isHidden());
        await ui.locator('label[for="analytics-review"]').click();
        assert.equal(await ui.locator('#analytics-source-1').isChecked(), false);
        assert.equal(await count.innerText(), (total - 1) + ' of ' + total + ' selected');
        await createCapture(admin, config)('review');
        assert.equal((await save(ui)).mode, 'review');
        assert.equal(await picker.count(), 1);
        const blocked = await cached();
        assert.equal(blocked.status(), 200);
        assert.equal(blocked.headers()['x-analytics-cacheable'], 'false');
        const restriction = (await blocked.json()).error;
        assert.match(restriction, /administrator/);
        await user.locator('#datasourcePreviewButton').click();
        await user.locator('#analyticsDialogContainer [role="alert"]').filter({hasText: restriction}).waitFor();
        await user.locator('#analyticsDialogBtnClose').click();
        const preview = await user.request.post(config.baseUrl + 'data', {headers, data: {type: 1, options: link}});
        assert.equal(preview.status(), 400);
        assert.equal((await preview.json()).error, restriction);
        assert.equal((await fixtureApi(user, 'data/importFile', 'POST', {reportId: datasetId, isDataset: true, path: '/' + filename})).error, restriction);
        assert.equal((await fixtureApi(user, 'dataload/execute', 'POST', {dataloadId: id})).message, restriction);
        assert.deepEqual(await loads(), before);
        assert.deepEqual(await fixtureApi(user, 'report/' + live), definition);
        assert.deepEqual((await fixtureApi(user, 'data/' + reportId)).data, stored.data);
        await visitor.reload();
        await visitor.locator('#noDataContainer').getByText(restriction).waitFor();
        await ensureAnalyticsLoaded(user, {...config, user: 'policyuser'});
        const widget = user.locator('#analyticsWidgetItem-report-' + live);
        await widget.getByText(restriction).waitFor();
        assert.equal(await widget.locator('.analyticsWidgetValue, canvas').count(), 0);
        assert.equal(await (await openPicker(user)).count(), 0);
        await user.keyboard.press('Escape');
        await openReportBasicSettings(user, 'Live');
        await user.locator('#sidebarReportUpdateButton:disabled').waitFor({state: 'attached'});
        await openReportAutomationTab(user, 'Stored', {reportId, datasetId});
        await user.locator('#datasourceSelect option[value="4"]').waitFor({state: 'attached'});
        await openDataloadEntry(user, id);
        assert.equal(await user.locator('#dataloadSchedule').isDisabled(), true);
        assert.equal(await user.locator('#dataloadSchedule').inputValue(), 'h');
        await user.locator('.dataloadItem:has([aria-expanded=true]) .dataloadTest').click();
        await user.locator('#analyticsDialogContainer [role="alert"]').filter({hasText: restriction}).waitFor();
        await admin.reload();
        await ui.locator('form').waitFor();
        assert.equal(await ui.locator('#analytics-source-1').isChecked(), false);
        await ui.locator('label[for="analytics-source-1"]').click();
        assert.equal((await save(ui)).mode, 'review');
        assert.equal((await fixtureApi(user, 'data/' + live)).data[0][0], 'Berlin');
        assert.equal((await fixtureApi(user, 'dataload/execute', 'POST', {dataloadId: id})).insert, 1);
        await Promise.all([admin, user, visitor].map(page => assertNoPageErrors(page)));
        console.log('PASS: admin access, CSRF, legacy, review, stale picker and ETag, public report, stored rows and imports');
    } catch (error) {
        console.error('Failed at', admin.url(), user.url());
        await Promise.all([createCapture(admin, config)('failure'), createCapture(user, config)('failure_state')]);
        throw error;
    } finally {
        try {
            await Promise.all([cleanupFixtures(user), file && deleteFileFixture(user, file)]);
        } finally {
            await browser.close();
        }
    }
})().catch(error => { console.error(error); process.exit(1); });
