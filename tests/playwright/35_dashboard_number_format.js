/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');
const path = require('node:path');
const {launchBrowser, assertNoPageErrors} = require('./browser');

(async () => {
    const browser = await launchBrowser();
    try {
        for (const locale of ['en-US', 'de-DE']) {
            const context = await browser.newContext({locale});
            const page = await context.newPage();
            await page.setContent(`<html lang="${locale}"><body><li id="analyticsWidgetItem-report-1"></li></body></html>`);
            await page.evaluate(() => {
                window.OCA = {Analytics: {}};
                window.OC = {generateUrl: value => '/' + value};
                window.moment = {};
                window.t = (_app, message) => message;
            });
            for (const asset of ['chartOptions.js', 'flexible.js', 'visualization.js', 'dashboard.js']) {
                await page.addScriptTag({path: path.resolve(__dirname, '../../js', asset)});
            }
            const processing = await page.evaluate(() => {
                const dashboard = OCA.Analytics.Dashboard;
                const report = {
                    options: {visualization: 'chart', dataoptions: '{"series":[{"hidden":true}]}',
                        filteroptions: '{"topN":{"type":"top","dimension":0,"number":1}}'},
                    data: Array.from({length: 25}, (_, index) => ['Item ' + index, 25 - index]),
                };
                const ranked = dashboard.processReceivedData(structuredClone(report));
                report.queryProcessing = {backendProcessed: true, topN: true};
                const full = OCA.Analytics.Visualization.prepareReportData(structuredClone(report));
                const widget = dashboard.processReceivedData(report);
                if (report.data.length !== 25 || typeof report.options.dataoptions !== 'string') throw new Error('Changed cached report');
                return {ranked: ranked.data, series: full.options.dataoptions.series,
                    full: full.data.length, limited: widget.data.length, first: widget.data[0]};
            });
            assert.deepEqual(processing, {ranked: [['Item 0', 25]], series: [{hidden: true}],
                full: 25, limited: 20, first: ['Item 5', 20]});
            for (const [error, message] of [['Your administrator has disabled this data source.', 'Your administrator has disabled this data source.'], [0, 'No data found']]) {
                await page.evaluate(error => {
                    const dashboard = OCA.Analytics.Dashboard;
                    const result = {error, data: [], thresholds: [], options: {id: 1, name: 'Report', visualization: 'chart'}};
                    dashboard.createWidgetContent(dashboard.processReceivedData(result), 0);
                }, error);
                assert.equal(await page.locator('.analyticsWidgetSmall').innerText(), message);
                assert.equal(await page.locator('.analyticsWidgetValue, canvas').count(), 0);
                assert.equal(await page.locator('a').getAttribute('href'), '/apps/analytics/r/1');
            }
            assert.equal(await page.evaluate(() => {
                const {annotations} = OCA.Analytics.Visualization.buildThresholdAnnotations([{value: '10,5'}], 'line');
                const operators = OCA.Analytics.Visualization.thresholdOperators;
                return annotations.threshold_0.value === 10.5 && operators.LT('0.00033', '0.01') && operators.LT(1e-10, '0.00033')
                    && operators.GT('99999999999999999999.1000000001', '99999999999999999999.1')
                    && operators.LT('-99999999999999999999.1000000001', '-99999999999999999999,1')
                    && operators.LT('9.00', '10,5') && operators.EQ('0.00', '-0,0') && operators.EQ('-0.5', '-,5')
                    && OCA.Analytics.Visualization.validateThreshold(1, '1.00', [
                        {dimension: '1', option: 'new', severity: 1},
                        {dimension: '1', option: '>=', value: '1,0', severity: 2},
                    ]) === 'color: Crimson'
                    && operators.EQ('12.50', '12.5000000000');
            }), true, 'Thresholds compare fractional values before display rounding');
            const cases = await page.evaluate(locale => {
                const results = [];
                const visualization = OCA.Analytics.Visualization;
                const german = locale === 'de-DE';
                for (const entry of [
                    {value: '0.00', expected: '0', color: 'crimson'},
                    {value: 0, expected: '0', color: 'crimson'},
                    {value: '1234.50', expected: german ? '1.234,5' : '1,234.5'},
                    {value: '-1234.50', expected: german ? '-1.234,5' : '-1,234.5', color: 'crimson'},
                    {value: '0.00', format: {format: 'number', decimals: '2'}, expected: german ? '0,00' : '0.00', color: 'crimson'},
                    {value: '1234.5000000000', expected: german ? '1.234,5' : '1,234.5'},
                    {value: '0.00033', format: {format: 'percent', decimals: '3'}, expected: german ? '0,033\u00a0%' : '0.033%', color: 'crimson'},
                    {value: '12.34', format: {format: 'number', decimals: '0'}, expected: '12', color: 'crimson'},
                    // Same rounded display, different sides of the strict threshold.
                    {value: '99.99', format: {format: 'number', decimals: '0'}, expected: '100', color: 'crimson'},
                    {value: 100, format: {format: 'number', decimals: '0'}, expected: '100'},
                    {value: '100.01', format: {format: 'number', decimals: '0'}, expected: '100'},
                    {value: '999999999.9999999999', target: '1000000000', expected: german ? '1.000.000.000' : '1,000,000,000', color: 'crimson'},
                    {value: '1234.50', format: {format: 'currency', currency: 'EUR', decimals: '2'}, stable: true,
                        expected: german ? '1.234,50\u00a0€' : '€1,234.50'},
                    {value: '0.25', format: {format: 'percent', decimals: '1'}, expected: german ? '25,0\u00a0%' : '25.0%', color: 'crimson'},
                    {value: '0.00', format: {format: 'text'}, expected: '0.00', color: 'crimson'},
                    {value: 'No data', expected: 'No data'},
                    {value: null, expected: ''},
                ]) {
                    const report = {
                        header: ['Item', 'Value'],
                        columnRefs: entry.stable ? ['dimension1', 'value'] : [],
                        data: [['Earlier', 42], ['Last', entry.value]],
                        options: {id: 1, name: 'Report', visualization: 'table', tableoptions: {}},
                        thresholds: entry.value === null ? [] : [{dimension: 1, option: 'LT', value: entry.target ?? 100, severity: 2}],
                    };
                    if (entry.format) {
                        report.options.tableoptions.columnFormats = [{
                            ...entry.format,
                            reference: visualization.getTableColumnReference('source', 1, 'Value', null, report.columnRefs[1]),
                        }];
                    }
                    const tableOptions = report.options.tableoptions;
                    const table = visualization.convertDataToDataTableFormat(report.data, tableOptions, report.header, null, report.columnRefs);
                    visualization.applyTableColumnFormats(table.columns, tableOptions);
                    const cell = document.createElement('div');
                    cell.innerHTML = table.columns[1].render(table.data[1][1], 'display');
                    OCA.Analytics.Dashboard.createWidgetContent(report, 0);
                    const widget = document.querySelector('.analyticsWidgetValue');
                    const panorama = document.createElement('div');
                    visualization.buildKpiDisplay(panorama, {...report, data: [report.data[1]]});
                    results.push({
                        panorama: panorama.querySelector('.kpiWidgetValue').textContent,
                        panoramaThreshold: panorama.querySelector('.kpiWidgetValue').style.color,
                        formatted: !!entry.format,
                        value: entry.value, actual: widget.textContent, table: cell.textContent,
                        expected: entry.expected, threshold: widget.style.color,
                        expectedThreshold: entry.color || '',
                        subheader: document.querySelector('.analyticsWidgetSmall').textContent,
                    });
                }
                return results;
            }, locale);
            for (const result of cases) {
                const label = `${locale}: ${result.value}`;
                assert.equal(result.table, result.expected, 'Table ' + label);
                assert.equal(result.actual, result.expected, 'Dashboard ' + label);
                if (result.formatted) assert.equal(result.panorama, result.expected, 'Panorama ' + label);
                assert.equal(result.panoramaThreshold, result.expectedThreshold, 'Panorama threshold ' + label);
                assert.equal(result.subheader, 'Last');
                assert.equal(result.threshold, result.expectedThreshold, 'Dashboard threshold ' + label);
            }
            await page.evaluate(async () => {
                const list = document.createElement('ul');
                list.id = 'ulAnalytics';
                document.body.append(list);
                window.fetch = async url => Response.json(url.endsWith('/panorama')
                    ? [{id: 5, name: 'Quarterly', favorite: 1}, {id: 7, name: 'Other', favorite: 0}] : []);
                await OCA.Analytics.Dashboard.getFavorites();
            });
            assert.deepEqual(await page.locator('#ulAnalytics a').allTextContents(), ['Quarterly']);
            assert.equal(await page.locator('#ulAnalytics a').getAttribute('href'), '/apps/analytics/pa/5');
            await assertNoPageErrors(page);
            await context.close();
        }
        console.log('PASS: Dashboard and Panorama values respect table formatting in en-US and de-DE; thresholds retain raw values.');
    } finally {
        await browser.close();
    }
})().catch(error => {
    console.error(error);
    process.exit(1);
});
