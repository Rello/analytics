/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');
const {launchBrowser} = require('./browser');
const {buildScenarioConfig, ensureAnalyticsLoaded, createCapture} = require('./common');
const config = buildScenarioConfig('55');

(async () => {
    const browser = await launchBrowser();
    const page = await browser.newPage({viewport: config.viewport});
    const capture = createCapture(page, config);
    const errors = [];
    page.on('pageerror', error => errors.push(error.stack));
    try {
        await ensureAnalyticsLoaded(page, config);
        const sharedFrame = dialog => dialog.evaluate(async element => {
            await Promise.all(element.getAnimations().map(animation => animation.finished));
            const style = (selector, properties) => {
                const css = getComputedStyle(selector ? element.querySelector(selector) : element);
                return properties.map(property => css[property]);
            };
            const title = element.querySelector(':scope > .analyticsDialogHeaderWrap .analyticsDialogTitle');
            return {
                labelled: element.getAttribute('aria-labelledby') === title.id && !!title.textContent,
                frame: style(null, ['borderRadius', 'boxShadow', 'backgroundColor']),
                header: style(':scope > .analyticsDialogHeaderWrap', ['padding', 'borderBottom']),
                title: style('.analyticsDialogTitle', ['fontSize', 'fontWeight', 'lineHeight']),
                close: style(':scope > .analyticsDialogClose', ['top', 'right', 'width', 'height']),
                footer: style(':scope > .analyticsDialogButtonrow', ['padding', 'gap', 'borderTop']),
                primary: style(':scope > .analyticsDialogButtonrow > .button.analyticsPrimary:not([hidden])',
                    ['padding', 'borderRadius', 'fontSize', 'minHeight']),
            };
        });
        const openWizard = async () => {
            await page.locator('#newReportButton').focus();
            await page.keyboard.press('Enter');
            await page.locator('#newMenuReport').focus();
            await page.keyboard.press('Enter');
            await page.locator('#wizardNewName').waitFor({state: 'visible'});
        };
        await openWizard();
        assert.equal(await page.locator('#analyticsWizard').getAttribute('role'), 'dialog');
        const frame = await sharedFrame(page.locator('#analyticsWizard'));
        assert.ok(frame.labelled);
        await capture('new_report');
        await page.locator('#wizardNewName').fill('Sales ');
        await page.locator('#wizardNewName').press('End');
        const variables = page.locator('#wizardNewName + button');
        await variables.press('Enter');
        await page.keyboard.press('Tab');
        await page.keyboard.press('Escape');
        assert.equal(await variables.getAttribute('aria-expanded'), 'false');
        assert.equal(await variables.evaluate(button => button === document.activeElement), true);
        await variables.click();
        await page.locator('.analyticsVariables:visible').getByText('%currentDate%').click();
        assert.equal(await page.locator('#wizardSheet h3').textContent(), 'Sales %currentDate%');
        await page.locator('#wizardNext').focus();
        await page.keyboard.press('Tab');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'wizardClose');
        await page.keyboard.press('Shift+Tab');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'wizardNext');
        await page.keyboard.press('Enter');
        await page.locator('#wizardNewTypePage').waitFor({state: 'visible'});
        await page.locator('#wizardPrevious').focus();
        await page.keyboard.press('Enter');
        await page.locator('#wizardNewName').waitFor({state: 'visible'});
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#analyticsWizard').count(), 0);
        assert.equal(await page.evaluate(() => document.activeElement.id), 'newReportButton');

        await page.evaluate(() => OCA.Analytics.handlers.create.dataset());
        assert.deepEqual(await sharedFrame(page.locator('#analyticsWizard')), frame);
        await capture('new_dataset');
        await page.locator('#wizardNewCancel').click();
        await page.evaluate(() => OCA.Analytics.Wizard.showFirstStart());
        assert.deepEqual(await sharedFrame(page.locator('#analyticsWizard')), frame);
        await page.locator('#wizardNext').click();
        await page.locator('#wizard-chartsPage').waitFor();
        await page.locator('#wizardPrevious').click();
        await page.locator('#wizard-startPage').waitFor();
        await capture('introduction');
        await page.keyboard.press('Escape');

        // All shared modal variants use native buttons, contain Tab and restore focus.
        for (const variant of ['simple', 'enhanced', 'confirm', 'info']) {
            await page.locator('#newReportButton').focus();
            await page.evaluate(variant => {
                const notification = OCA.Analytics.Notification;
                if (variant === 'confirm') notification.confirm('Keyboard check', 'Confirmation', notification.dialogClose);
                else if (variant === 'info') notification.info('Keyboard check', 'Information', 'Guidance');
                else {
                    notification.htmlDialogInitiate('Keyboard check', notification.dialogClose, {variant});
                    const content = document.createElement('div');
                    content.innerHTML = '<label>Value <input></label>';
                    notification.htmlDialogUpdate(content, 'Guidance');
                }
            }, variant);
            const dialog = page.getByRole('dialog', {name: 'Keyboard check'});
            assert.deepEqual(await sharedFrame(dialog), frame, variant + ' must use the shared dialog frame and buttons');
            if (variant === 'confirm') await capture('confirmation');
            assert.equal(await dialog.getByRole('button', {name: 'OK', exact: true}).count(), 1);
            await dialog.getByRole('button', {name: 'OK', exact: true}).focus();
            await page.keyboard.press('Tab');
            assert.equal(await page.evaluate(() => document.activeElement.id), 'analyticsDialogBtnClose');
            await page.keyboard.press('Shift+Tab');
            assert.equal(await page.evaluate(() => document.activeElement.id), 'analyticsDialogBtnGo');
            await page.keyboard.press('Escape');
            assert.equal(await dialog.count(), 0);
            assert.equal(await page.evaluate(() => document.activeElement.id), 'newReportButton');
        }

        for (const width of [390, 320]) {
            await page.setViewportSize({width, height: 844});
            await openWizard();
            await page.locator('#wizardMore summary').click();
            for (const id of ['wizardNewName', 'wizardNewSubheader', 'wizardNewGrouping']) {
                await page.locator('#' + id).scrollIntoViewIfNeeded();
                const bounds = await page.locator('#' + id).evaluate(element => {
                    const input = element.getBoundingClientRect();
                    const body = document.getElementById('pageBody').getBoundingClientRect();
                    return {left: input.left, right: input.right, top: input.top, bottom: input.bottom,
                        bodyLeft: body.left, bodyRight: body.right, bodyTop: body.top, bodyBottom: body.bottom};
                });
                assert.ok(bounds.left >= bounds.bodyLeft && bounds.right <= bounds.bodyRight, id + ' must fit horizontally');
                assert.ok(bounds.top >= bounds.bodyTop && bounds.bottom <= bounds.bodyBottom, id + ' must be reachable by scrolling');
            }
            await page.locator('#wizardNewName').scrollIntoViewIfNeeded();
            await capture('wizard_mobile_' + width);
            assert.ok(await page.locator('#wizardSheet').isHidden());
            await page.locator('.wizardPreviewHeading button').click();
            await page.locator('#wizardSheet canvas').waitFor();
            await page.locator('#wizardNext').click();
            await page.locator('#wizardNewTypeStored').click();
            await page.locator('#wizardNewTypeStoredNew').click();
            await page.locator('#wizardNext').click();
            await page.locator('#wizardNewCreate').waitFor();
            await capture('layout_mobile_' + width);
            assert.ok(await page.locator('#pageBody').evaluate(el => el.scrollWidth <= el.clientWidth));
            await page.keyboard.press('Escape');
        }
        // Long progress messages and translated actions must leave the footer reachable.
        await page.evaluate(() => {
            const notification = OCA.Analytics.Notification;
            notification.htmlDialogInitiate('Export', null, {closeOnly: true, primaryLabel: 'Close this dialog and return to the report'});
            notification.htmlDialogUpdate(document.createElement('div'), 'Starting export');
            for (let i = 1; i <= 50; i++) notification.htmlDialogUpdateAdd('Page ' + i);
        });
        await sharedFrame(page.locator('#analyticsDialogContainer'));
        assert.ok(await page.locator('#analyticsDialogGuidance').evaluate(el =>
            el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1), 'Show the latest progress');
        assert.ok(await page.locator('#analyticsDialogBtnGo').evaluate(button => {
            const bounds = button.getBoundingClientRect();
            const frame = button.closest('.analyticsDialog').getBoundingClientRect();
            return bounds.bottom <= frame.bottom && bounds.left >= frame.left && bounds.right <= frame.right
                && button.scrollWidth <= button.clientWidth && button.scrollHeight <= button.clientHeight;
        }), 'The entire action button must remain visible');
        await page.locator('#analyticsDialogBtnGo').click();
        assert.deepEqual(errors, []);
        console.log(JSON.stringify({scriptId: '55', status: 'PASS'}));
    } catch (error) {
        await capture('failure').catch(() => {});
        console.log(JSON.stringify({scriptId: '55', status: 'FAIL', error: error.message, errors}));
        process.exitCode = 1;
    } finally {
        await browser.close();
    }
})();
