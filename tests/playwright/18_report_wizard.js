/**
 * SPDX-FileCopyrightText: 2027 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {launchBrowser, assertNoPageErrors} = require('./browser');
const {buildScenarioConfig, createCapture, ensureAnalyticsLoaded} = require('./common');
const {uploadFileFixture, deleteFileFixture} = require('./fixtures/files');
const {closeScenario, fixtureApi, trackReportCreation} = require('./fixtures/reports');

const config = buildScenarioConfig('18', {viewport: {width: 1100, height: 800}});
(async () => {
    const browser = await launchBrowser();
    const page = await browser.newPage({viewport: config.viewport});
    const capture = createCapture(page, config);
    let file;
    try {
        await ensureAnalyticsLoaded(page, config);
        const filename = 'wizard-' + randomUUID() + '.csv';
        file = await uploadFileFixture(page, filename, 'Shop,Month,Revenue\nOnline,Jan,120\nOnline,Feb,240', 'text/csv');
        // Supply two templates for a real source without requiring a third-party app.
        await page.route('**/datasource/own', async route => {
            const response = await route.fetch();
            const json = await response.json();
            json.reportTemplates = {...json.reportTemplates, 1: {
                monthly: {
                    name: 'Monthly revenue',
                    report: {name: 'Revenue', subheader: 'Monthly totals', visualization: 'ct', chart: 'column',
                        link: JSON.stringify({hasHeader: 'true', timestamp: 'false'})},
                    options: {tableoptions: '{"order":[[0,"desc"]]}'},
                },
                table: {name: 'Sales list', report: {name: 'Sales list', visualization: 'table', link: {hasHeader: 'false'}}},
            }};
            await route.fulfill({response, json});
        });
        // Simulate an older provider arriving after the user has edited the local file form.
        let releaseProvider;
        const providerReady = new Promise(resolve => { releaseProvider = resolve; });
        await page.route('**/datasource/registered', async route => {
            await providerReady;
            await route.fulfill({json: {
                datasources: {9955: 'Tables'},
                options: {9955: [{id: 'tableId', name: 'Table', type: 'tf', placeholder: '1-Sales/1:2-Online/'}]},
                reportTemplates: {9955: {monthly: {name: 'Monthly inventory', report: {visualization: 'table'}}}},
            }});
        });
        await page.locator('#newReportButton').click();
        await page.locator('#newMenuReport').click();
        const title = page.locator('#wizardNewName');
        const next = page.locator('#wizardNext');
        const back = page.locator('#wizardPrevious');
        const picker = page.locator('#wizardPicker');
        const browse = page.locator('#wizardBrowse');
        const apply = page.locator('#wizardApply');
        const source = page.locator('#wizardNewDatasource');
        const chart = page.locator('#wizardReportPreviewChart');
        const table = page.locator('#wizardReportPreviewTable');
        await title.fill('  ');
        await next.click();
        assert.equal(await title.getAttribute('aria-invalid'), 'true');
        await title.fill('Monthly sales');
        await page.locator('#wizardBrowse:enabled').waitFor();
        await capture('details');
        await browse.click();
        const group = picker.locator('details[data-source="1"]');
        assert.equal(await group.locator('button').count(), 2);
        assert.equal(await group.locator('.analyticsDatasourceIcon').count(), 1);
        await capture('templates');
        await page.locator('#wizardSearch').fill('CSV list');
        assert.equal(await picker.locator('.wizardNewTemplateItem').count(), 1);
        assert.ok(await chart.isHidden());
        assert.ok(await table.isVisible());
        await page.locator('#wizardSearch').fill('no matching source');
        assert.ok(await apply.isDisabled());
        await page.keyboard.press('Escape');
        assert.equal(await title.inputValue(), 'Monthly sales');
        assert.equal(await browse.getAttribute('aria-pressed'), 'false');
        await next.click();
        await next.click();
        assert.equal(await source.getAttribute('aria-invalid'), 'true');
        await source.selectOption('1');
        const link = page.locator('#wizardNewDatasourceSection #link');
        await link.fill('/' + filename);
        releaseProvider();
        await source.locator('option[value="9955"]').waitFor({state: 'attached'});
        assert.equal(await source.inputValue(), '1');
        assert.equal(await link.inputValue(), '/' + filename);
        await page.locator('#wizardSourceTemplates').click();
        assert.equal(await picker.locator('details').count(), 1);
        await group.getByText('Sales list').click();
        await apply.click();
        assert.equal(await page.locator('#wizardNewDatasourceSection #hasHeader').inputValue(), 'false');
        await back.click();
        await page.locator('#wizardNewTemplateOwnReport').click();
        await next.click();
        assert.equal(await link.inputValue(), '/' + filename);
        assert.equal(await page.locator('#wizardNewDatasourceSection #hasHeader').inputValue(), 'true');
        await next.click();
        assert.equal(await page.locator('#chartBar').getAttribute('aria-pressed'), 'true');
        for (const id of ['chartBar', 'chartTime', 'chartLine', 'chartFunnel', 'chartDonut', 'chartArea']) {
            await page.locator('#' + id).click();
            const preview = await chart.locator('canvas').evaluate(canvas => {
                const instance = Chart.getChart(canvas);
                return {
                    width: instance.width,
                    axis: instance.scales.x?.type,
                    circumference: instance.options.circumference,
                    valid: instance.getDatasetMeta(0).data.every(point => !point.skip),
                };
            });
            assert.ok(preview.width > 0 && preview.valid, id);
            if (id === 'chartDonut') assert.equal(preview.circumference, 180);
            else if (id !== 'chartFunnel') assert.equal(preview.axis, ['chartTime', 'chartArea'].includes(id) ? 'time' : 'category');
        }
        await capture('layout');
        await page.locator('#chartTableNone').click();
        assert.ok(await table.isHidden());
        await page.locator('#chartNone').click();
        assert.ok(await chart.isHidden());
        await back.click();
        await page.locator('#wizardSourceTemplates').click();
        await group.getByText('Monthly revenue').click();
        await apply.click();
        await capture('source');
        await next.click();
        assert.ok(await page.locator('#wizardNewVisualTemplateHint').isVisible());
        await page.locator('#wizardUnlock').click();
        assert.equal(await page.locator('#chartBar').getAttribute('aria-pressed'), 'true');
        await back.click();
        assert.equal(await link.inputValue(), '/' + filename);
        await back.click();
        await browse.click();
        assert.equal(await picker.locator('details[data-source="9955"] button').count(), 1);
        await picker.getByText('Monthly inventory').click();
        assert.ok(await chart.isHidden());
        await group.getByText('Monthly revenue').click();
        await apply.click();
        assert.equal(await title.inputValue(), 'Monthly sales');
        await next.click();
        await next.click();
        const id = await trackReportCreation(page, () => page.locator('#wizardNewCreate').click());
        await page.locator('#analyticsWizard').waitFor({state: 'detached'});
        const saved = await fixtureApi(page, 'report/' + id);
        assert.equal(saved.name, 'Monthly sales');
        assert.equal(saved.subheader, 'Monthly totals');
        assert.equal(Number(saved.type), 1);
        assert.equal(Number(saved.dataset), 0);
        assert.equal(JSON.parse(saved.link).link, '/' + filename);
        assert.equal(saved.visualization, 'ct');
        assert.equal(saved.chart, 'column');
        assert.deepEqual(JSON.parse(saved.tableoptions).order, [[0, 'desc']]);
        await assertNoPageErrors(page);
        console.log('PASS: report wizard validation, grouped templates, preview, draft restoration and saved settings');
    } catch (error) {
        await capture('failure').catch(() => {});
        throw error;
    } finally {
        try {
            if (file) await deleteFileFixture(page, file);
        } finally {
            await closeScenario(page, browser);
        }
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
