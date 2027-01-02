/**
 * SPDX-FileCopyrightText: 2027 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');
const {launchBrowser, assertNoPageErrors} = require('./browser');
const {buildScenarioConfig, createCapture, ensureAnalyticsLoaded, waitForIdle, waitForSplashScreenHidden} = require('./common');
const {cleanupFixtures, createGroupFixture, createReportFixture, fixtureApi, trackFixture} = require('./fixtures/reports');

const config = buildScenarioConfig('60');
assert.equal(config.baseUrl, process.env.ANALYTICS_ISOLATED_URL, 'Use ./tests/run-playwright.sh 60 with a disposable server');

async function saveBeforeOverview(page, reportId) {
    const report = 'report/' + reportId;
    const url = config.baseUrl + report + '/options';
    const before = await fixtureApi(page, report);
    await page.locator('#tableContainer thead th').last().click();
    await page.locator('#saveIcon').waitFor();
    await page.locator('#overviewButton').click();
    const save = page.locator('#analyticsDialogBtnGo');

    // A rejected write must leave the edited report open for retry.
    await page.route(url, route => route.fulfill({status: 409, json: {error: 'Save rejected'}}), {times: 1});
    await save.click();
    await page.getByText('Save rejected', {exact: true}).first().waitFor();
    assert.ok(await save.isEnabled());
    assert.ok(await page.locator('#analytics-content-report').isVisible());
    assert.ok(await page.evaluate(() => OCA.Analytics.unsavedChanges));
    assert.deepEqual(await fixtureApi(page, report), before);

    const [response] = await Promise.all([
        page.waitForResponse(url),
        save.click(),
    ]);
    assert.equal(await response.json(), true);
    await waitForIdle(page);
    assert.ok(await page.locator('#overviewSearch').isVisible());
    assert.equal(await page.evaluate(() => OCA.Analytics.unsavedChanges), false);
    const after = await fixtureApi(page, report);
    assert.deepEqual(JSON.parse(after.tableoptions).order, [[2, 'asc']]);
    assert.equal(after.dataset, before.dataset);
}

(async () => {
    const browser = await launchBrowser();
    const page = await browser.newPage({viewport: config.viewport});
    const capture = createCapture(page, config);
    const input = page.locator('#overviewSearch');
    const results = page.locator('#overviewResults');
    try {
        await ensureAnalyticsLoaded(page, config);
        await createGroupFixture(page, 'Quarterly folder');
        const {reportId, datasetId} = await createReportFixture(page, 'Quarterly sales', {seed: true});
        await saveBeforeOverview(page, reportId);
        const panorama = await trackFixture(page, 'panorama', await fixtureApi(page, 'panorama', 'POST', {type: 1, parent: 0}));
        await fixtureApi(page, 'panorama/' + panorama, 'PUT', {
            name: 'Quarterly highlights', type: 1, parent: 0, filters: [],
            pages: [{name: 'Overview', layoutId: 5, reports: [{type: 0, value: reportId}]}],
        });
        await fixtureApi(page, 'favorite/' + reportId, 'POST', {favorite: 'true'});
        await page.goto(config.baseUrl);
        await page.locator('#analyticsWidgetItem-report-' + reportId + ' canvas').waitFor();
        await waitForSplashScreenHidden(page);
        await waitForIdle(page);

        assert.equal(await page.locator('#app-navigation #newReportButton').count(), 0);
        assert.ok(await page.locator('#app-navigation #settingsButton').isVisible());
        const create = page.locator('#ulQuickstart #newReportButton');
        await create.press('Enter');
        const menu = page.locator('#overviewNewMenu');
        assert.deepEqual(await menu.locator('a').evaluateAll(items => items.map(item => item.id)),
            ['newMenuReport', 'newMenuPanorama', 'newMenuDataset', 'newMenuImport']);
        const [chooser] = await Promise.all([
            page.waitForEvent('filechooser'),
            menu.locator('#newMenuImport').click(),
        ]);
        assert.equal(await chooser.element().getAttribute('id'), 'importFile');
        await chooser.setFiles([]);
        assert.ok(await menu.isHidden());
        assert.ok(await create.evaluate(el => el === document.activeElement));

        const before = await fixtureApi(page, 'recent');
        await page.keyboard.press('/');
        assert.ok(await input.evaluate(el => el === document.activeElement));
        await input.fill('  QUARTERLY  ');
        await capture('search');
        const links = results.locator('a');
        assert.deepEqual((await links.evaluateAll(nodes => nodes.map(a => a.href))).sort(),
            ['r/' + reportId, 'd/' + datasetId, 'pa/' + panorama].map(path => config.baseUrl + path).sort(),
            'Search excludes folders and lists each favorite only once');
        await input.fill('no matching report');
        assert.equal(await links.count(), 0);
        assert.equal(await results.innerText(), 'No results found');
        await input.press('Escape');
        assert.ok(await results.isHidden());
        assert.deepEqual(await fixtureApi(page, 'recent'), before, 'Searching never opens an item');

        await input.fill('quarterly highlights');
        await input.press('ArrowDown');
        assert.ok(await links.evaluate(el => el === document.activeElement));
        await page.keyboard.press('Enter');
        await page.locator('canvas#myWidget0-0').waitFor();
        await page.locator('#overviewButton').click();
        await input.waitFor();
        assert.equal(await input.inputValue(), '');
        await page.locator('#analytics-recent-list a[data-item_type="panorama"]').waitFor();
        await capture('overview');

        await page.locator('#hideQuickstart').click();
        await page.reload();
        await page.locator('#showQuickstart').waitFor();
        assert.ok(await page.locator('#ulQuickstart').isHidden());
        await page.setViewportSize({width: 390, height: 844});
        await page.locator('#newReportButton').click();
        await capture('new-menu');
        await page.locator('#overviewNewMenu a[data-type="report"]').click();
        await page.locator('#wizardNewTemplateOwnReport').waitFor();
        await page.keyboard.press('Escape');
        await page.locator('#showQuickstart').click();
        await page.reload();
        await page.locator('#ulQuickstart').waitFor();
        assert.ok(await page.locator('#showQuickstart').isHidden());
        await page.locator('#infoBoxIntro').click();
        await page.locator('#analyticsWizard').waitFor();
        await page.keyboard.press('Escape');
        await waitForIdle(page);
        await capture('mobile');
        await assertNoPageErrors(page);
        console.log('PASS: save before leaving, overview search, keyboard navigation, Quickstart persistence and mobile creation');
    } catch (error) {
        await capture('failure');
        throw error;
    } finally {
        try {
            await cleanupFixtures(page);
        } finally {
            await browser.close();
        }
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
