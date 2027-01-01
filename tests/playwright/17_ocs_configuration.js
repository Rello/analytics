/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
const assert = require('node:assert/strict');
const {launchBrowser, assertNoPageErrors} = require('./browser');
const {buildScenarioConfig, ensureAnalyticsLoaded, createCapture} = require('./common');
const {closeScenario, fixtureApi, trackFixture} = require('./fixtures/reports');
const config = buildScenarioConfig('17');
(async () => {
    const browser = await launchBrowser();
    const page = await browser.newPage({viewport: config.viewport});
    const capture = createCapture(page, config);
    const call = (path, method = 'GET', body) => page.evaluate(async ({path, method, body}) => {
        const r = await fetch(OC.generateUrl('/ocs/v2.php/apps/analytics/api/v1/' + path), {
            method, headers: Object.fromEntries([...OCA.Analytics.headers(), ['Accept', 'application/json']]),
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        return {status: r.status, envelope: await r.json()};
    }, {path, method, body});
    const ok = async (path, method, body) => {
        const r = await call(path, method, body);
        assert.ok(r.status >= 200 && r.status < 300, JSON.stringify(r));
        assert.equal(r.envelope.ocs.meta.status, 'ok', JSON.stringify(r));
        return r.envelope.ocs.data;
    };
    const create = async (kind, body) => {
        const r = await ok(kind, 'POST', body);
        await trackFixture(page, kind.slice(0, -1), r.id);
        return r;
    };
    const regular = path => fixtureApi(page, path);
    try {
        await ensureAnalyticsLoaded(page, config);
        const providers = await ok('datasources');
        assert.ok(providers.datasources['1']);
        const d = await create('datasets', {name: 'OCS configuration ' + Date.now(), dimension1: 'Region', dimension2: 'Month', value: 'Revenue', subheader: 'Created by OCS'});
        assert.equal(d.subheader, 'Created by OCS');
        const unprotectedStatus = await page.evaluate(async id => {
            const response = await fetch(OC.generateUrl('/ocs/v2.php/apps/analytics/api/v1/datasets/' + id), {
                method: 'PUT',
                headers: {'Content-Type': 'application/json', 'Accept': 'application/json'},
                body: JSON.stringify({name: 'Missing request protection'}),
            });
            return response.status;
        }, d.id);
        assert.equal(unprotectedStatus, 412, 'Authenticated writes require a CSRF token or OCS header');
        assert.equal((await ok('datasets/' + d.id)).name, d.name);
        await ok('datasets/' + d.id, 'PUT', {name: 'OCS data renamed'});
        const added = await ok('datasets/' + d.id + '/data/add', 'POST', {data: [
            {dimension1: 'North', dimension2: '2026-11', value: '42'},
            {dimension1: 'South', dimension2: '2026-11', value: '28'},
        ]});
        assert.equal(added.success, true);
        const options = {animation: {duration: 0}, elements: {line: {tension: 0.37}}};
        const r1 = await create('reports', {name: 'OCS chart', dataset: Number(d.id), chartoptions: options});
        const r2 = await create('reports', {name: 'OCS table', dataset: Number(d.id), visualization: 'table'});
        const rejected = await call('reports', 'POST', {name: 'Invalid mode', dataset: Number(d.id), visualization: 'invalid'});
        assert.equal(rejected.status, 400);
        assert.equal(rejected.envelope.ocs.data.error.code, 'INVALID_CONFIGURATION');
        const datasetReports = (await ok('reports')).filter(r => Number(r.dataset) === Number(d.id));
        assert.deepEqual(datasetReports.map(r => Number(r.id)).sort(), [Number(r1.id), Number(r2.id)].sort());
        const reportPath = 'reports/' + r1.id;
        assert.equal(r1.visualization, 'ct');
        for (const details of [{}, {subheader: 'Should not be saved'}]) {
            const result = await call(reportPath, 'PUT', {visualization: 'invalid', ...details});
            assert.equal(result.status, 400);
            assert.equal(result.envelope.ocs.data.error.code, 'INVALID_CONFIGURATION');
            assert.deepEqual(await ok(reportPath + '/configuration'), r1);
        }
        await ok(reportPath, 'PUT', {visualization: 'chart'});
        assert.equal((await regular('report/' + r1.id)).visualization, 'chart');
        await ok(reportPath, 'PUT', {visualization: 'ct', subheader: 'Both views'});
        const combined = await regular('report/' + r1.id);
        assert.equal(combined.visualization, 'ct');
        assert.equal(combined.subheader, 'Both views');
        assert.equal((await regular('report/' + r2.id)).visualization, 'table');
        const implicit = await create('reports', {name: 'OCS implicit dataset', type: 2, dataset: 0});
        await trackFixture(page, 'dataset', implicit.dataset);
        const edited = await ok('reports/' + r1.id, 'PUT', {chart: 'line'});
        assert.deepEqual(edited.chartoptions, options);
        assert.equal(edited.dataset, Number(d.id));
        const data = await ok('reports/' + r1.id + '/data');
        assert.equal(data.data.length, 2);
        assert.equal((await call('reports/' + r1.id, 'PUT', {dataset: 2147483647})).status, 400);
        assert.deepEqual((await ok('reports/' + r1.id + '/configuration')).chartoptions, options);
        const live = await create('reports', {name: 'OCS live settings', type: 6, dataset: 0,
            link: {url: 'https://example.test/?token=PRIVATE', path: 'sales', auth: 'PRIVATE', customHeaders: 'PRIVATE'}});
        assert.equal(live.link.auth, 'PRIVATE');
        assert.equal(live.value, 'Value');
        const renamed = await ok('reports/' + live.id, 'PUT', {name: 'Renamed live report'});
        assert.equal(Number(renamed.version), Number(live.version) + 1);
        const area = await ok('reports/' + live.id, 'PUT', {chart: 'areaSt100'});
        assert.equal(area.chart, 'areaSt100');
        assert.equal(Number(area.version), Number(renamed.version) + 1);
        const rawLive = await regular('report/' + live.id);
        assert.deepEqual(live.link, JSON.parse(rawLive.link));
        assert.deepEqual((await ok('reports/' + live.id + '/configuration')).link, live.link);
        const newUrl = 'https://example.test/s/sample-capability';
        const repointed = await ok('reports/' + live.id, 'PUT', {link: {url: newUrl}});
        assert.deepEqual(repointed.link, {url: newUrl});
        assert.deepEqual((await ok('reports/' + live.id + '/configuration')).link, repointed.link);
        assert.deepEqual(JSON.parse((await regular('report/' + live.id)).link), {url: newUrl});
        await ok('reports/' + live.id, 'PUT', {link: null});
        const clearedSource = JSON.parse((await regular('report/' + live.id)).link);
        assert.deepEqual(Object.keys(clearedSource), []);
        // Deleting the test dataset also removes its dataloads.
        const load = await ok('dataloads', 'POST', {name: 'OCS stored load', dataset: Number(d.id), datasource: 1, option: {link: '/test.csv', hasHeader: 'true'}});
        assert.equal((await ok('datasets/' + d.id + '/dataloads')).length, 1);
        await ok('dataloads/' + load.id, 'PUT', {name: 'OCS load renamed', schedule: 'e'});
        const savedLoads = await regular('dataload?datasetId=' + d.id);
        const savedLoad = await ok('dataloads/' + load.id);
        assert.deepEqual(savedLoad.option, JSON.parse(savedLoads.dataloads[0].option));
        assert.equal((await call('dataloads/' + load.id, 'PUT', {schedule: 'w', name: 'Invalid'})).status, 400);
        assert.deepEqual(await ok('dataloads/' + load.id), savedLoad);
        const schema = require('../../openapi.json').components.schemas.FlexibleColumn.properties;
        const dimensionName = 'R'.repeat(255);
        const flexible = await create('datasets', {name: 'OCS flexible', storageMode: 'flexible_shared', columns: [
            {name: dimensionName, type: 'text', role: 'dimension'}, {name: 'Revenue', type: 'decimal', role: 'measure'},
        ]});
        assert.equal(flexible.columns[0].name, dimensionName);
        assert.equal(schema.name.maxLength, dimensionName.length);
        assert.equal(flexible.columns[0].defaultAggregation, null);
        assert.ok(schema.defaultAggregation.nullable && schema.defaultAggregation.enum.includes(null));
        const firstCol = flexible.columns[0].ref, secondCol = flexible.columns[1].ref;
        const records = await ok('datasets/' + flexible.id + '/records', 'POST', {schemaVersion: flexible.schemaVersion, records: [{values: {[firstCol]: 'North', [secondCol]: '12.5'}}]});
        assert.ok(records);
        const queried = await ok('datasets/' + flexible.id + '/query', 'POST', {aggregate: false, limit: 10});
        assert.equal(queried.data.length, 1);
        const recordId = queried.recordIds[0];
        await ok('datasets/' + flexible.id + '/records/' + recordId, 'PUT', {schemaVersion: flexible.schemaVersion, values: {[firstCol]: 'North', [secondCol]: '20'}});
        await ok('datasets/' + flexible.id + '/records/' + recordId, 'DELETE');
        assert.equal((await ok('datasets/' + flexible.id + '/query', 'POST', {aggregate: false, limit: 10})).data.length, 0);
        await ok('datasets/' + flexible.id, 'PUT', {name: 'OCS flexible renamed', expectedSchemaVersion: flexible.schemaVersion});
        assert.equal((await call('datasets/' + flexible.id, 'PUT', {name: 'stale', expectedSchemaVersion: 999})).status, 409);
        const pages = [{name: 'Overview', layoutId: 5, reports: [{type: 0, value: Number(r1.id)}, {type: 0, value: Number(r2.id)}]}];
        const filters = [{id: 'region', label: 'Region', enabled: true, operator: 'EQ',
            mappings: [{reportId: Number(r1.id), dimension: 'dimension1', dimensionLabel: 'Region'}]}];
        const panorama = await create('panoramas', {name: 'OCS Panorama', pages, filters});
        const panoramaPath = 'panoramas/' + panorama.id;
        const remaining = [{name: 'Overview', layoutId: 6, reports: [pages[0].reports[1]]}];
        const invalidPages = await call(panoramaPath, 'PUT', {pages: remaining});
        assert.equal(invalidPages.status, 400);
        assert.deepEqual(await ok(panoramaPath), panorama);
        const failed = await call('panoramas', 'POST', {name: 'Invalid later call', pages: [{name: 'Bad', layoutId: 99, reports: []}]});
        assert.equal(failed.status, 400);
        assert.equal((await ok('reports/' + r1.id + '/configuration')).id, r1.id);
        pages[0].reports.reverse();
        pages[0].layoutId = 3;
        pages[0].reports.push({type: 1, value: 'Created using individual OCS calls'});
        const rearranged = await ok(panoramaPath, 'PUT', {pages});
        assert.deepEqual(rearranged.filters, panorama.filters);
        assert.equal(rearranged.pages[0].reports[0].value, Number(r2.id));
        // Verify a Chart.js setting absent from Analytics controls after navigation and reload.
        await page.goto(new URL(r1.url, config.baseUrl).href);
        await page.waitForFunction(() => Object.values(Chart.instances).some(c => c.options.elements.line.tension === 0.37));
        await page.reload();
        await page.waitForFunction(() => Object.values(Chart.instances).some(c => c.options.elements.line.tension === 0.37));
        await page.locator('#app-splash-screen').waitFor({state: 'hidden'});
        await capture('native-chart-option-after-reload');
        await page.goto(new URL(panorama.url, config.baseUrl).href);
        await page.waitForFunction(() => document.querySelectorAll('.flex-item').length === 4 && Object.values(Chart.instances).some(c => c.options.elements.line.tension === 0.37));
        await page.reload();
        await page.waitForFunction(() => document.body.innerText.includes('Created using individual OCS calls'));
        await page.locator('#app-splash-screen').waitFor({state: 'hidden'});
        await capture('api-created-panorama-after-reload');
        await ok(panoramaPath, 'PUT', {pages: remaining, filters: []});
        assert.deepEqual((await ok(panoramaPath)).filters, []);
        assert.equal((await regular('data/pa/' + r2.id + '?panoramaId=' + panorama.id)).data.length, 2);
        const cleared = await ok('reports/' + r1.id, 'PUT', {chartoptions: null});
        assert.equal(cleared.chartoptions, null);
        await assertNoPageErrors(page);
        console.log('PASS: OCS configuration, visualization validation, classic/flexible data, rendering and reload, source settings and schema conflicts.');
    } finally {
        await closeScenario(page, browser);
    }
})().catch(e => {console.error(e); process.exit(1);});
