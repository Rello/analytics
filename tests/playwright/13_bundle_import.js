/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const fs = require('node:fs');
const {uploadFileFixture, deleteFileFixture} = require('./fixtures/files');
const {trackFixture, cleanupFixtures, fixtureApi} = require('./fixtures/reports');
const {launchBrowser} = require('./browser');
const {buildScenarioConfig, ensureAnalyticsLoaded, createCapture} = require('./common');
const config = buildScenarioConfig('13');
const bundle = JSON.parse(fs.readFileSync('resources/demo.json', 'utf8'));
(async () => {
    const browser = await launchBrowser();
    const page = await browser.newPage({viewport: config.viewport});
    const capture = createCapture(page, config);
    const issues = [];
    page.on('pageerror', error => issues.push(error.message));
    const api = (path, method = 'GET', body) => page.evaluate(async ({path, method, body}) => {
        const response = await fetch(OC.generateUrl('apps/analytics/' + path), {
            method, headers: OCA.Analytics.headers(), body: body === undefined ? undefined : JSON.stringify(body),
        });
        return {status: response.status, data: await response.json()};
    }, {path, method, body});
    const resources = {datasets: 'dataset', reports: 'report', panoramas: 'panorama'};
    const state = async () => Object.fromEntries(await Promise.all(Object.entries(resources).map(async ([kind, path]) => {
        const items = await fixtureApi(page, path);
        return [kind, new Set(items.map(item => Number(item.id)))];
    })));
    let uploaded;
    try {
        await ensureAnalyticsLoaded(page, config);
        const initial = await state();
        const trackId = async (kind, id) => {
            assert.ok(!initial[kind].has(Number(id)), 'Import returned a pre-existing ' + resources[kind]);
            await trackFixture(page, resources[kind], id);
        };
        const track = async result => {
            assert.equal(result.kind, 'bundle');
            assert.notEqual(result.reused, true);
            // Only own IDs from this import response. Track folders first so children are removed first.
            for (const folder of bundle.folders) await trackId(folder.scope, result.folders[folder.key]);
            for (const kind of Object.keys(resources)) {
                for (const item of bundle[kind]) await trackId(kind, result[kind][item.key]);
            }
            assert.equal(result.panoramaId, result.panoramas[bundle.entrypoint]);
        };
        const invalid = structuredClone(bundle);
        invalid.panoramas[0].pages[0].reports[0].value = 'foreign-report';
        assert.equal((await api('report/import/', 'POST', {raw: JSON.stringify(invalid)})).status, 400);
        assert.deepEqual(await state(), initial);

        const first = await page.evaluate(async bundle => OCA.Analytics.Sidebar.Report.import(null, JSON.stringify(bundle), null,
            {refreshNavigation: false, rethrowError: true}), bundle);
        await track(first);
        assert.equal(first.reports['annual-revenue'] > 0, true);
        const revenue = (await api('report/' + first.reports['annual-revenue'])).data;
        const growth = (await api('report/' + first.reports['revenue-growth'])).data;
        const ranking = (await api('report/' + first.reports['sales-ranking'])).data;
        const raw = (await api('report/' + first.reports['sales-raw-data'])).data;
        assert.equal(revenue.dataset, growth.dataset);
        assert.equal(ranking.dataset, raw.dataset);
        assert.equal(Number(revenue.parent), first.folders['demo-reports']);
        const panorama = (await api('panorama/' + first.panoramaId)).data;
        const pages = JSON.parse(panorama.pages);
        assert.equal(pages[0].reports[5].value, first.reports['sales-ranking']);
        for (const filter of JSON.parse(panorama.filters)) {
            assert.equal(filter.showInHeader, true);
            for (const mapping of filter.mappings) assert.ok(Object.values(first.reports).includes(mapping.reportId));
        }
        const show = async id => {
            await page.goto(config.baseUrl + 'pa/' + id);
            await page.waitForFunction(() => document.querySelectorAll('.kpiWidgetValue').length === 2
                && ['0-2', '0-3', '0-4', '0-5'].every(id => Chart.getChart('myWidget' + id)?.data.datasets.length));
            await page.locator('#app-splash-screen').waitFor({state: 'hidden'});
            await page.locator('#panoramaQuickFilters select').first().waitFor({state: 'visible'});
            const values = await page.locator('.kpiWidgetValue').allTextContents();
            assert.ok(values[0].includes('€'));
            assert.ok(values[1].includes('%'));
        };
        await show(first.panoramaId);
        await capture('imported-six-tile-panorama');
        await show(first.panoramaId);
        // Header filter selections target the newly imported reports, not source installation IDs.
        const scenario = JSON.parse(panorama.filters).find(filter => filter.label === 'Scenario');
        const filtered = await api('data/pa/' + first.reports['monthly-revenue-vs-target'] + '?'
            + new URLSearchParams({panoramaId: first.panoramaId, variables: JSON.stringify({[scenario.id]: 'Actual'})}));
        assert.equal(filtered.status, 200);
        assert.equal(Number(filtered.data.error), 0);
        assert.equal(filtered.data.data.length, 12);
        assert.ok(filtered.data.data.every(row => row.includes('Actual')));

        // Exercise the normal Nextcloud file import route as well as inline JSON.
        const name = 'analytics-bundle-test-' + randomUUID() + '.json';
        uploaded = await uploadFileFixture(page, name, JSON.stringify(bundle), 'application/json');
        const second = await fixtureApi(page, 'report/import/', 'POST', {path: '/' + name});
        await track(second);
        assert.notEqual(second.panoramaId, first.panoramaId);
        assert.notEqual(second.datasets['performance-kpis'], first.datasets['performance-kpis']);

        const legacyReport = bundle.reports.find(report => report.key === 'sales-ranking');
        const legacyDataset = bundle.datasets.find(dataset => dataset.key === legacyReport.dataset);
        const oldFile = JSON.stringify({report: {...legacyReport, type: 2, link: '{}',
            dimension1: legacyDataset.dimension1, dimension2: legacyDataset.dimension2, value: legacyDataset.value,
            ...Object.fromEntries(['chartoptions', 'dataoptions', 'filteroptions', 'tableoptions'].map(key => [key, JSON.stringify(legacyReport[key])]))},
            data: legacyDataset.data, dataload: [], threshold: []});
        const legacy = await api('report/import/', 'POST', {raw: oldFile});
        assert.equal(legacy.status, 200);
        assert.ok(Number.isInteger(legacy.data) && legacy.data > 0);
        await trackId('reports', legacy.data);
        await trackId('datasets', (await fixtureApi(page, 'report/' + legacy.data)).dataset);
        assert.equal((await api('data/' + legacy.data)).data.error, 0);

        // Install through the first-start endpoint, then exercise its actual UI launcher.
        const installed = await fixtureApi(page, 'demo', 'POST');
        assert.ok(Number.isSafeInteger(installed.panoramaId) && installed.panoramaId > 0);
        if (installed.reused !== true) await track(installed);
        const demoPath = 'panorama/' + installed.panoramaId;
        const originalName = (await fixtureApi(page, demoPath)).name;
        await Promise.all([
            page.waitForURL(url => url.pathname.endsWith('/pa/' + installed.panoramaId)),
            page.evaluate(() => { OCA.Analytics.Wizard.demo(); }),
        ]);
        let expectedName = originalName;
        if (installed.reused !== true) {
            expectedName = 'User-edited installed demo';
            await fixtureApi(page, demoPath + '/rename', 'PUT', {name: expectedName});
        }
        const again = await fixtureApi(page, 'demo', 'POST');
        assert.equal(again.panoramaId, installed.panoramaId);
        assert.equal(again.reused, true);
        assert.equal((await fixtureApi(page, demoPath)).name, expectedName);
        assert.deepEqual(issues, []);
    } catch (error) {
        await capture('failure');
        throw error;
    } finally {
        const tasks = [cleanupFixtures(page)];
        if (uploaded) tasks.push(deleteFileFixture(page, uploaded));
        const results = await Promise.allSettled(tasks);
        await browser.close();
        const failures = results.filter(result => result.status === 'rejected').map(result => result.reason);
        if (failures.length) throw new AggregateError(failures, 'Bundle import cleanup failed');
    }
    console.log('PASS: inline/file bundles, shared datasets, remapped tiles/filters, normal report import, first-start navigation and repeat-install preservation.');
})().catch(error => {console.error(error); process.exitCode = 1;});
