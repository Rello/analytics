/**
 * SPDX-FileCopyrightText: 2027 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const axe = require('axe-core');
const {launchBrowser, assertNoPageErrors} = require('./browser');
const {openDataloadEntry} = require('./common');

(async () => {
    const browser = await launchBrowser();
    try {
        const page = await browser.newPage();
        const root = path.resolve(__dirname, '../..');
        const templates = fs.readFileSync(path.join(root, 'templates/part.templates.php'), 'utf8');
        const [, automation] = templates.match(/<template id="templateDataload">([\s\S]*?)<\/template>/);
        const [preview] = templates.match(/<template id="templateDatasourcePreview">[\s\S]*?<\/template>/);
        await page.setContent((automation + preview).replace(/<\?php[\s\S]*?\?>/g, ''));
        await page.evaluate(() => {
            window.OCA = {};
            window.OC = {generateUrl: path => path};
            window.moment = {};
            window.t = (_app, message) => message;
        });
        for (const asset of ['app', 'visualization', 'flexible', 'dataset', 'userGuidance']) {
            await page.addScriptTag({path: path.join(root, 'js', asset + '.js')});
        }
        await page.evaluate(() => {
            const loads = OCA.Analytics.Dataset.Dataload;
            OCA.Analytics.Filter = {optionTextsArray: {EQ: 'Equal'}};
            OCA.Analytics.datasources = {datasources: {1: 'CSV'}, options: {1: [
                {id: 'link', name: 'File'},
                {id: 'numberFormat', name: 'Input number format', type: 'valueList', placeholder: 'default-Default/comma-Decimal comma'},
            ]}};
            loads.datasetDescriptor = {storageMode: 'flexible_shared', columns: [{ref: 'c_1', name: 'City', role: 'dimension'}]};
            loads.dataloadArray = [
                {id: 1, name: 'Replace', datasource: 1, schedule: 'd', option: '{"link":"one.csv","delete":"true"}',
                    storage_mapping: {sourceHeader: ['City'], columns: [{column: 'c_1', sourceIndex: 0}]}},
                {id: 2, name: 'Append', datasource: 1, schedule: '', option: '{"link":"two.csv"}'},
            ];
            for (const job of loads.dataloadArray) {
                document.getElementById('dataLoadList').append(loads.buildDataloadRow(job));
            }
            window.messages = [];
            OCA.Analytics.Notification.notification = (type, message) => messages.push({type, message});
            window.requests = [];
            window.fetch = async (url, {method, body}) => {
                requests.push({url, method, body: JSON.parse(body)});
                if (method === 'PUT') {
                    return new Promise(resolve => {
                        window.finishSave = (update, status = 200) => resolve(Response.json({update}, {status}));
                    });
                }
                if (url.endsWith('/simulate')) return Response.json({header: ['City'], data: [['Berlin']], error: 0});
                return Response.json({insert: 1, update: 0, delete: 0, error: 0});
            };
        });

        await openDataloadEntry(page, 1);
        await page.evaluate(axe.source);
        const violations = await page.evaluate(async () => (await axe.run('#dataSourceOptions', {
            runOnly: ['label', 'select-name'],
        })).violations.map(rule => [rule.id, rule.impact, rule.nodes.map(node => node.target)]));
        assert.deepEqual(violations, []);
        assert.equal(await page.getByRole('combobox', {name: 'Input number format'}).inputValue(), 'default');
        assert.equal(await page.locator('#delete').inputValue(), 'true');
        await openDataloadEntry(page, 2);
        await page.locator('#dataloadSchedule').selectOption('h');
        await page.evaluate(() => finishSave(true));
        await page.waitForFunction(() => messages.some(item => item.message === 'Saved'));
        const schedule = await page.evaluate(() => requests[0]);
        assert.equal(schedule.url, 'apps/analytics/dataload/2');
        assert.equal(schedule.body.schedule, 'h');
        assert.equal(JSON.parse(schedule.body.option).link, 'two.csv');
        assert.equal(JSON.parse(schedule.body.option).delete, 'false', 'A schedule change must not inherit replacement mode');

        await openDataloadEntry(page, 1);
        await page.locator('#dataloadName').fill('Edited');
        await page.locator('#testrunCheckbox').uncheck();
        await page.locator('#dataloadExecuteButton').click();
        await openDataloadEntry(page, 2);
        assert.deepEqual(await page.evaluate(() => requests.map(request => request.method)), ['PUT', 'PUT']);
        await page.evaluate(() => finishSave(true));
        await page.waitForFunction(() => requests.length === 3);
        const [, save, run] = await page.evaluate(() => requests);
        assert.equal(save.url, 'apps/analytics/dataload/1');
        assert.equal(JSON.parse(save.body.option).delete, 'true');
        assert.equal(run.url, 'apps/analytics/dataload/execute');
        assert.equal(Number(run.body.dataloadId), 1, 'Run the saved load even if another row is selected');
        assert.equal(await page.locator('#dataloadName').inputValue(), 'Append');
        assert.equal(await page.locator('#dataloadSchedule').inputValue(), 'h');
        await openDataloadEntry(page, 1);
        assert.equal(await page.locator('#dataloadName').inputValue(), 'Edited');
        assert.equal(await page.locator('#dataloadSchedule').inputValue(), 'd');

        for (const [status, simulate] of [[200, false], [400, true]]) {
            await page.evaluate(() => { messages.length = requests.length = 0; });
            await page.locator('#dataloadName').fill('Rejected');
            await page.locator('#testrunCheckbox').setChecked(simulate);
            await page.locator('#dataloadExecuteButton').click();
            await page.evaluate(status => finishSave(false, status), status);
            await page.waitForFunction(() => messages.some(item => item.type === 'error') || requests.length > 1);
            assert.deepEqual(await page.evaluate(() => requests.map(request => request.method)), ['PUT']);
            assert.deepEqual(await page.evaluate(() => messages.map(item => item.type)), ['error']);
            assert.equal(await page.locator('#analyticsDialogContainer').count(), 0);
            await openDataloadEntry(page, 1);
            assert.equal(await page.locator('#dataloadName').inputValue(), 'Edited');
        }
        await page.locator('#dataloadExecuteButton').click();
        await page.evaluate(() => finishSave(true));
        await page.locator('#analyticsDialogContainer td').getByText('Berlin').waitFor();
        assert.equal(await page.evaluate(() => requests.at(-1).url), 'apps/analytics/dataload/simulate');
        await assertNoPageErrors(page);
        console.log('PASS: load selection keeps replacement, scheduling and execution tied to the submitted job');
    } finally {
        await browser.close();
    }
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
