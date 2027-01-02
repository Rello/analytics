/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
const assert = require('node:assert/strict');
const {launchBrowser} = require('./browser');
const {buildScenarioConfig, buildUniqueName, closePreviewDialog, ensureAnalyticsLoaded, createCapture, openReportBasicSettings} = require('./common');
const {closeScenario, fixtureApi, trackFixture, trackReportCreation} = require('./fixtures/reports');
const config = buildScenarioConfig('38');
async function checkWorkbookSelection(page) {
    const sheets = '**/apps/analytics/datasource/spreadsheet/sheets?*';
    await page.route(sheets, route => route.fulfill({json: {
        sheets: route.request().url().includes('other.xlsx') ? ['Default'] : ['Default', 'Sales'],
    }}));
    await page.locator('#wizardNewDatasource').selectOption('7');
    const link = page.locator('#dataSourceOptions #link');
    const sheet = page.locator('#dataSourceOptions #sheet');
    await link.fill('/sales_2027-01-02.xlsx');
    await link.dispatchEvent('change');
    await sheet.selectOption('Sales');
    await page.locator('#link + button').click();
    await link.evaluate(input => input.setSelectionRange(7, 17));
    await page.locator('.analyticsVariables:visible').getByText('%today%(Y-m-d)', {exact: true}).click();
    await sheet.locator('option[value="Default"]').waitFor({state: 'attached'});
    assert.equal(await sheet.inputValue(), 'Sales');
    assert.equal(await link.inputValue(), '/sales_%today%(Y-m-d).xlsx');
    await link.fill('/other.xlsx');
    await link.dispatchEvent('change');
    await sheet.locator('option').filter({hasText: 'Sales (unavailable)'}).waitFor({state: 'attached'});
    assert.equal(await sheet.inputValue(), 'Sales');

    const pending = new Promise(resolve => page.route(sheets, resolve, {times: 1}));
    await link.fill('/latest.xlsx');
    await link.dispatchEvent('change');
    const request = await pending;
    try {
        await page.locator('#dataSourceOptions #range').fill('A1:C3');
        await page.locator('#wizardNext').click();
        const id = await trackReportCreation(page, () => page.locator('#wizardNewCreate').click());
        const saved = await fixtureApi(page, 'report/' + id);
        assert.deepEqual(JSON.parse(saved.link), {link: '/latest.xlsx', sheet: 'Sales', range: 'A1:C3'});
        await page.locator('#analyticsWizard').waitFor({state: 'detached'});
    } finally {
        await request.fulfill({json: {sheets: ['Default', 'Sales']}});
        await page.unroute(sheets);
    }
}

(async () => {
    const browser = await launchBrowser();
    const page = await browser.newPage({viewport: config.viewport});
    const capture = createCapture(page, config);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const source = 'https://raw.githubusercontent.com/Rello/analytics/7524e54cce8d64e60a609a86275a5af892269f32/sample_data/sample1.csv';
    try {
        await ensureAnalyticsLoaded(page, config);
        await page.locator('#newReportButton').click();
        await page.locator('#newMenuReport').click();
        await page.locator('#wizardNext').click();
        await page.locator('#wizardNewTypeRealtime').click();
        await page.locator('#wizardNewDatasource').selectOption({label: 'External: CSV'});
        await page.getByRole('textbox', {name: 'External URL'}).fill(source);
        const format = page.getByRole('combobox', {name: 'Input number format'});
        await format.press('End');
        assert.equal(await format.inputValue(), 'dot');
        await format.press('Home');
        assert.equal(await format.inputValue(), 'default');
        const type = await page.locator('#wizardNewDatasource').inputValue();
        const invalidSelection = await page.evaluate(async type => {
            const response = await fetch(OC.generateUrl('apps/analytics/data'), {
                method: 'POST', headers: OCA.Analytics.headers(),
                body: JSON.stringify({type: Number(type), options: JSON.stringify({hasHeader: 'unavailable'})})
            });
            return {status: response.status, body: await response.json()};
        }, type);
        assert.equal(invalidSelection.status, 400);
        assert.ok(invalidSelection.body.error);
        await page.locator('#datasourcePreviewButton').click();
        await page.locator('.datasourcePreview tbody tr').first().waitFor();
        assert.ok(await page.locator('#analyticsWizard').evaluate(wizard => wizard.inert));
        assert.equal(await page.locator('#simulationData').isVisible(), false);
        await page.locator('.datasourcePreviewRaw summary').click();
        assert.equal(JSON.parse(await page.locator('#simulationData').innerText()).data.length, 20);
        await capture('wizard_preview');
        await page.locator('#analyticsDialogBtnClose').click();
        assert.equal(await page.locator('#analyticsWizard').evaluate(wizard => wizard.inert), false);
        assert.equal(await page.evaluate(() => document.activeElement.id), 'datasourcePreviewButton');
        assert.equal(await page.locator('#dataSourceOptions #link').inputValue(), source);
        await checkWorkbookSelection(page);
        const name = buildUniqueName('Datasource preview');
        await trackFixture(page, 'report', await fixtureApi(page, 'report', 'POST', {
            name, subheader: '', parent: 0, type: Number(type), dataset: 0,
            link: JSON.stringify({link: source, columns: '', offset: ''}), visualization: 'table', chart: 'line',
            dimension1: '', dimension2: '', value: '',
        }));
        await ensureAnalyticsLoaded(page, config);
        await openReportBasicSettings(page, name);
        await page.locator('#sidebarReportName + button').click();
        assert.equal(await page.locator('.analyticsVariables:visible').getByText('%owner%').count(), 0);
        await page.locator('#sidebarReportName + button').click();
        await page.locator('#reportDatasourceSectionHeader').click();
        if (await page.locator('#optionSectionHeader').isVisible()) await page.locator('#optionSectionHeader').click();
        await page.locator('#dataSourceOptions #columns').fill('1,3');
        assert.equal(await format.inputValue(), 'default');
        await page.getByRole('spinbutton', {name: 'Ignore leading rows'}).fill('59');
        await page.locator('#datasourcePreviewButton').click();
        await page.locator('.datasourcePreview tbody tr').first().waitFor();
        assert.equal(await page.locator('#simulationData').isVisible(), false);
        await page.locator('.datasourcePreviewRaw summary').click();
        assert.deepEqual(JSON.parse(await page.locator('#simulationData').innerText()).data, [['Germany', 83073100]]);
        await capture('sidebar_unsaved_preview');
        await closePreviewDialog(page);
        assert.equal(await page.locator('#dataSourceOptions #offset').inputValue(), '59');
        // Cancel before any columns have arrived. Neither an early Apply nor a late response can clear the draft.
        const pending = new Promise(resolve => page.route('**/apps/analytics/data', resolve, {times: 1}));
        const columns = page.locator('#dataSourceOptions #columns');
        await columns.click();
        const route = await pending;
        try {
            const posted = JSON.parse(route.request().postDataJSON().options);
            assert.ok(!('dataSourceType' in posted) && !('columns' in posted));
            assert.ok(await page.locator('#analyticsDialogBtnGo').isDisabled());
            await page.locator('#analyticsDialogBtnCancel').click();
            assert.equal(await columns.inputValue(), '1,3');
        } finally {
            await route.fulfill({json: {header: ['A', 'B'], data: []}});
        }
        await page.route('**/apps/analytics/data', route => route.fulfill({json:{error:'Preview failure <unsafe>', data:[], rawdata:'broken,<unsafe>'}}));
        await page.locator('#datasourcePreviewButton').click();
        await page.getByRole('alert').filter({hasText:'Preview failure <unsafe>'}).waitFor();
        assert.equal(await page.locator('#analyticsDialogContent unsafe').count(), 0);
        assert.equal(await page.locator('#simulationData').isVisible(), true);
        assert.equal(JSON.parse(await page.locator('#simulationData').innerText()).rawdata, 'broken,<unsafe>');
        await page.locator('#analyticsDialogBtnClose').click();
        await page.unroute('**/apps/analytics/data');
        assert.deepEqual(errors, []);
    } catch (error) {
        await capture('failure');
        throw error;
    } finally {
        await closeScenario(page, browser);
    }
    console.log('PASS: wizard preview, sidebar unsaved settings, errors, dialog return');
})().catch(error => {console.error(error); process.exitCode = 1;});
