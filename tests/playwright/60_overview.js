/**
 * SPDX-FileCopyrightText: 2027 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');
const {launchBrowser, assertNoPageErrors} = require('./browser');
const {buildScenarioConfig, createCapture, ensureAnalyticsLoaded, renameNavigationEntry, waitForIdle, waitForSplashScreenHidden} = require('./common');
const {cleanupFixtures, createGroupFixture, createReportFixture, fixtureApi, trackFixture} = require('./fixtures/reports');

const config = buildScenarioConfig('60');
assert.equal(config.baseUrl, process.env.ANALYTICS_ISOLATED_URL, 'Use ./tests/run-playwright.sh 60 with a disposable server');

async function saveBeforeOverview(page, reportId) {
    const report = 'report/' + reportId;
    const url = config.baseUrl + report + '/options';
    const before = await fixtureApi(page, report);
    assert.equal(await fixtureApi(page, 'report/0/options', 'POST', {
        chartoptions: '{}', dataoptions: '[]', filteroptions: '{}', tableoptions: '{}',
    }), false, 'Saving a missing report must not report success');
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

async function duringToolbarSave(page, url, action, rejection) {
    let release;
    const held = new Promise(resolve => { release = resolve; });
    await page.route(url, async route => {
        await held;
        if (rejection) await route.fulfill({status: 409, json: {error: rejection}});
        else await route.continue();
    }, {times: 1});
    try {
        await Promise.all([page.waitForRequest(url), page.locator('#saveIcon').click()]);
        await action();
    } finally {
        release();
    }
    await page.waitForFunction(() => !OCA.Analytics.Filter.pendingSave);
}

async function savePanoramaBeforeOverview(page, id) {
    const path = 'panorama/' + id;
    const url = config.baseUrl + path;
    await page.evaluate(() => OCA.Analytics.Panorama.handleEditButton());
    const heading = page.locator('#panoramaHeader');
    await heading.fill('Quarterly interim');
    await duringToolbarSave(page, url, () => heading.fill('Quarterly results'));
    const before = await fixtureApi(page, path);
    assert.equal(before.name, 'Quarterly interim');
    assert.equal(await heading.innerText(), 'Quarterly results');
    assert.ok(await page.evaluate(() => OCA.Analytics.unsavedChanges));
    await page.locator('#overviewButton').click();
    const save = page.locator('#analyticsDialogBtnGo');
    await page.route(url, route => route.fulfill({json: false}), {times: 1});
    await save.click();
    await page.waitForFunction(() => OCA.Analytics.unsavedChanges && !document.getElementById('analyticsDialogBtnGo')?.disabled);
    assert.ok(await save.isVisible());
    assert.ok(await heading.isEditable());
    assert.deepEqual(await fixtureApi(page, path), before);
    await save.click();
    await page.locator('#overviewSearch').waitFor();
    await waitForIdle(page);
    assert.ok(await page.locator('#overviewSearch').isVisible(), 'The saved panorama must not reopen');
    const after = await fixtureApi(page, path);
    assert.equal(after.name, 'Quarterly results');
    assert.equal(after.pages, before.pages);
    const rows = page.locator('#navigationDatasets a[data-item_type="panorama"][data-id="' + id + '"]');
    assert.deepEqual(await rows.allTextContents(), ['Quarterly results', 'Quarterly results']);
}

async function leaveDuringToolbarSave(page, id) {
    const path = 'report/' + id;
    const url = config.baseUrl + path + '/options';
    const before = await fixtureApi(page, path);
    await page.locator('#tableContainer thead th').last().click();
    await duringToolbarSave(page, url, async () => {
        await page.locator('#overviewButton').click();
        assert.ok(await page.locator('#analytics-content-report').isVisible(), 'Wait for the pending write');
    }, 'Toolbar save rejected');
    await page.getByText('Toolbar save rejected', {exact: true}).first().waitFor();
    assert.ok(await page.locator('#analytics-content-report').isVisible());
    assert.ok(await page.evaluate(() => OCA.Analytics.unsavedChanges));
    assert.deepEqual(await fixtureApi(page, path), before);
    await page.locator('#overviewButton').click();
    await page.locator('#analyticsDialogBtnCancel').click();
}

(async () => {
    const browser = await launchBrowser();
    const page = await browser.newPage({viewport: config.viewport});
    const capture = createCapture(page, config);
    const input = page.locator('#overviewSearch');
    const results = page.locator('#overviewResults');
    try {
        await ensureAnalyticsLoaded(page, config);
        const groupId = await createGroupFixture(page, 'Quarterly folder');
        const {reportId, datasetId} = await createReportFixture(page, 'Quarterly sales', {seed: true});
        await saveBeforeOverview(page, reportId);
        const panorama = await trackFixture(page, 'panorama', await fixtureApi(page, 'panorama', 'POST', {type: 1, parent: 0}));
        await fixtureApi(page, 'panorama/' + panorama, 'PUT', {
            name: 'Quarterly highlights', type: 1, parent: 0, filters: [],
            pages: [{name: 'Overview', layoutId: 5, reports: [{type: 0, value: reportId}]}],
        });
        await fixtureApi(page, 'report/' + reportId + '/group', 'POST', {groupId});
        await fixtureApi(page, 'favorite/' + reportId, 'POST', {favorite: 'true'});
        await fixtureApi(page, 'panoramaFavorite/' + panorama, 'POST', {favorite: 'true'});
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
        const panoramaEntry = page.locator('#section-panoramas .active > a[data-id="' + panorama + '"]');
        assert.ok(await panoramaEntry.isVisible());
        await savePanoramaBeforeOverview(page, panorama);
        await input.waitFor();
        assert.equal(await input.inputValue(), '');
        await page.locator('#analytics-recent-list a[data-item_type="panorama"]').waitFor();
        await capture('overview');

        // Force overflow even with a small fixture so a selected row can still be off screen.
        await page.locator('#navigationDatasets').evaluate(list => list.style.maxHeight = '150px');
        await page.locator('#analyticsWidgetItem-report-' + reportId + ' canvas').click();
        await page.locator('#reportHeader').filter({hasText: 'Quarterly sales'}).waitFor();
        const reportEntry = page.locator('#dataset-report-' + groupId + ' .active > a[data-id="' + reportId + '"]');
        assert.ok(await reportEntry.isVisible(), 'A favorite opens its report folder and selects the original row');
        assert.ok(await reportEntry.evaluate(link => {
            const row = link.getBoundingClientRect();
            const list = document.getElementById('navigationDatasets').getBoundingClientRect();
            return row.top >= list.top && row.bottom <= list.bottom;
        }), 'The entire selected report is scrolled into view');
        await renameNavigationEntry(page, 'Quarterly sales', 'Sales forecast', reportId);
        assert.equal(await page.locator('#reportHeader').innerText(), 'Sales forecast');
        assert.equal((await fixtureApi(page, 'report/' + reportId)).name, 'Sales forecast');
        await leaveDuringToolbarSave(page, reportId);
        await input.fill('sales forecast');
        assert.equal(await links.count(), 1);
        await links.click();
        await page.locator('#reportHeader').filter({hasText: 'Sales forecast'}).waitFor();
        // Change views in the same task as the XHR starts, before it can complete.
        assert.ok(await page.evaluate(id => {
            const analytics = OCA.Analytics;
            analytics.Report.Backend.getData();
            const request = analytics.currentXhrRequest;
            analytics.Report.Backend.startRefreshTimer(1);
            analytics.Navigation.revealItem('dataset', id).click();
            return request.readyState === XMLHttpRequest.UNSENT && !analytics.currentXhrRequest && !analytics.refreshTimer;
        }, datasetId));
        await page.locator('#tabHeaderDataset').waitFor();
        await page.locator('#overviewButton').click();
        await page.locator('#analyticsWidgetItem-panorama-' + panorama + ' a').click();
        await page.locator('canvas#myWidget0-0').waitFor();
        assert.ok(await panoramaEntry.isVisible(), 'A favorite selects its original panorama row');
        await page.locator('#overviewButton').click();

        await page.locator('#hideQuickstart').click();
        await page.reload();
        await page.locator('#showQuickstart').waitFor();
        assert.ok(await page.locator('#ulQuickstart').isHidden());
        await page.setViewportSize({width: 390, height: 844});
        await page.locator('#newReportButton').click();
        await capture('new-menu');
        await page.locator('#overviewNewMenu a[data-type="report"]').click();
        await page.locator('#wizardNewName').waitFor();
        await page.keyboard.press('Escape');
        await page.locator('#showQuickstart').click();
        await page.reload();
        await page.locator('#ulQuickstart').waitFor();
        assert.ok(await page.locator('#showQuickstart').isHidden());
        await page.locator('#infoBoxIntro').click();
        await page.locator('#wizard-startPage').waitFor();
        for (const slide of ['charts', 'filter', 'datasource', 'dataload']) {
            await page.locator('#wizardNext').click();
            await page.locator('#wizard-' + slide + 'Page').waitFor();
        }
        await page.locator('#wizardNext').click();
        await page.locator('#wizardDemo').waitFor();
        await page.locator('#wizardEnd').click();
        await page.locator('#analyticsWizard').waitFor({state: 'detached'});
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
