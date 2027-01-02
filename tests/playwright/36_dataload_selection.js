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
        const dialog = fs.readFileSync(path.join(root, 'templates/partials/dialog.php'), 'utf8');
        const [template, automation] = templates.match(/<template id="templateDataload">([\s\S]*?)<\/template>/);
        const [row] = templates.match(/<template id="templateDataloadRow">[\s\S]*?<\/template>/);
        const [more] = templates.match(/<template id="templateDataloadMore">[\s\S]*?<\/template>/);
        const [preview] = templates.match(/<template id="templateDatasourcePreview">[\s\S]*?<\/template>/);
        const panel = '<div id="tabContainerDataload">' + automation + '</div>';
        await page.setContent((panel + template + row + more + preview + dialog).replace(/<\?php[\s\S]*?\?>/g, ''));
        await page.evaluate(() => {
            window.OCA = {};
            window.OC = {imagePath: (_app, path) => path, generateUrl: path => path};
            window.moment = {};
            window.t = (_app, message) => message;
        });
        for (const asset of ['app', 'datasourceIcons', 'visualization', 'flexible', 'dataset', 'userGuidance']) {
            await page.addScriptTag({path: path.join(root, 'js', asset + '.js')});
        }
        await page.evaluate(() => {
            const loads = OCA.Analytics.Dataset.Dataload;
            OCA.Analytics.Filter = {optionTextsArray: {EQ: 'Equal'}};
            OCA.Analytics.datasources = {datasources: {1: 'CSV', 99: 'Plugin'}, options: {1: [
                {id: 'link', name: 'File'},
                {id: 'numberFormat', name: 'Input number format', type: 'valueList', placeholder: 'default-Default/comma-Decimal comma'},
            ], 99: [
                {id: 'source', name: 'Source'},
                {type: 'section', name: 'Connection'},
                {id: 'region', name: 'Region', type: 'longtext'},
                {type: 'section', name: 'Formatting'},
                {id: 'format', name: 'Format'},
            ]}};
            loads.datasetDescriptor = {storageMode: 'flexible_shared', columns: [{ref: 'c_1', name: 'City', role: 'dimension'}]};
            loads.dataloadArray = [
                {id: 1, name: 'Replace', datasource: 1, schedule: 'd', option: '{"link":"one.csv","delete":"true"}',
                    storage_mapping: {sourceHeader: ['City'], columns: [{column: 'c_1', sourceIndex: 0}]}},
                {id: 2, name: 'Append', datasource: 99, schedule: '', option: '{"source":"two.csv","region":"eu","format":"csv"}'},
                {id: 3, name: 'Unavailable', datasource: 100, schedule: '', option: '{}'},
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
                        const saved = JSON.parse(body);
                        window.finishSave = (update, status = 200) => resolve(Response.json({
                            ...saved, update, revision: 'saved-' + requests.length,
                            storageMapping: JSON.stringify(saved.storageMapping),
                        }, {status}));
                    });
                }
                if (url.endsWith('/simulate')) return Response.json({header: ['City'], data: [['Berlin']], error: 0});
                return Response.json({insert: 1, update: 0, delete: 0, error: 0});
            };
        });

        const first = page.locator('.dataloadItem[data-dataload-id="1"]');
        const second = page.locator('.dataloadItem[data-dataload-id="2"]');
        const runFirst = async () => {
            await first.locator('.dataloadRun').click();
            await page.locator('#analyticsDialogBtnGo').click();
        };
        assert.equal(await page.locator('#dataloadDetail').isVisible(), false);
        await openDataloadEntry(page, 1);
        assert.equal(await first.locator('.dataloadToggle').getAttribute('aria-expanded'), 'true');
        await first.locator('.dataloadToggle').click();
        assert.equal(await first.locator('.dataloadToggle').getAttribute('aria-expanded'), 'false');
        await openDataloadEntry(page, 1);
        await page.evaluate(axe.source);
        const violations = await page.evaluate(async () => (await axe.run('#dataSourceOptions', {
            runOnly: ['label', 'select-name'],
        })).violations.map(rule => [rule.id, rule.impact, rule.nodes.map(node => node.target)]));
        assert.deepEqual(violations, []);
        assert.equal(await page.getByRole('combobox', {name: 'Input number format'}).inputValue(), 'default');
        assert.equal(await page.locator('#delete').inputValue(), 'true');
        assert.equal(await first.locator('details').count(), 1);
        await openDataloadEntry(page, 2);
        assert.equal(await second.locator('details').count(), 1);
        assert.equal(await second.locator('#delete').isVisible(), true);
        assert.equal(await second.locator('#region').isVisible(), false);
        await second.locator('summary').click();
        assert.deepEqual(await second.locator('details h4').allTextContents(), ['Connection', 'Formatting']);
        assert.equal(await second.locator('#dataloadCopyButton').isVisible(), true);
        await second.locator('#region').fill('us');
        await second.locator('summary').click();
        await page.locator('#dataloadSchedule').selectOption('h');
        assert.equal(await page.evaluate(() => requests.length), 0);
        await page.locator('#dataloadUpdateButton').click();
        await page.evaluate(() => finishSave(true));
        await page.waitForFunction(() => messages.some(item => item.message === 'Saved'));
        const schedule = await page.evaluate(() => requests[0]);
        assert.equal(schedule.url, 'apps/analytics/dataload/2');
        assert.equal(schedule.body.schedule, 'h');
        assert.equal(JSON.parse(schedule.body.option).source, 'two.csv');
        assert.equal(JSON.parse(schedule.body.option).region, 'us');
        assert.equal(JSON.parse(schedule.body.option).format, 'csv');
        assert.equal(JSON.parse(schedule.body.option).delete, 'false', 'A schedule change must not inherit replacement mode');

        await openDataloadEntry(page, 1);
        assert.equal(await first.locator('#region').count(), 0);
        await page.locator('#dataloadName').fill('Edited');
        await second.locator('.dataloadTest').click();
        await page.locator('#analyticsDialogContainer td').getByText('Berlin').waitFor();
        assert.equal(await page.evaluate(() => requests.at(-1).body.dataloadId), '2');
        await page.locator('#analyticsDialogBtnGo').click();
        assert.equal(await page.locator('#dataloadName').inputValue(), 'Edited');
        assert.deepEqual(await page.evaluate(() => requests.map(request => request.method)), ['PUT', 'POST']);
        await page.evaluate(() => { requests.length = 0; });
        await first.locator('.dataloadTest').click();
        await first.locator('.dataloadRun').click();
        assert.equal(await page.locator('#analyticsDialogContainer').count(), 0, 'Unsaved edits cannot be run');
        assert.equal(await page.evaluate(() => requests.length), 0, 'Test and Run must never save a draft');
        await page.locator('#dataloadUpdateButton').click();
        assert.equal(await first.evaluate(row => row.inert), true);
        await first.locator('.dataloadRun').evaluate(button => button.click());
        assert.equal(await page.locator('#analyticsDialogContainer').count(), 0);
        await openDataloadEntry(page, 2);
        assert.deepEqual(await page.evaluate(() => requests.map(request => request.method)), ['PUT']);
        await page.evaluate(() => finishSave(true));
        await page.waitForFunction(() => !document.querySelector('.dataloadItem').inert);
        const save = await page.evaluate(() => requests[0]);
        assert.equal(save.url, 'apps/analytics/dataload/1');
        assert.equal(JSON.parse(save.body.option).delete, 'true');
        assert.equal(save.body.storageMapping.columns[0].sourceIndex, 0);
        assert.equal(await page.locator('#dataloadName').inputValue(), 'Append');
        assert.equal(await page.locator('#dataloadSchedule').inputValue(), 'h');
        await runFirst();
        const run = await page.evaluate(() => requests[1]);
        assert.equal(run.url, 'apps/analytics/dataload/execute');
        assert.equal(Number(run.body.dataloadId), 1, 'Run the saved load even if another row is selected');
        assert.equal(run.body.revision, 'saved-1');
        await openDataloadEntry(page, 1);
        assert.equal(await page.locator('#dataloadName').inputValue(), 'Edited');
        assert.equal(await page.locator('#dataloadSchedule').inputValue(), 'd');

        for (const status of [200, 400]) {
            await page.evaluate(() => { messages.length = requests.length = 0; });
            await page.locator('#dataloadName').fill('Rejected');
            await page.locator('#dataloadUpdateButton').click();
            await page.evaluate(status => finishSave(false, status), status);
            await page.waitForFunction(() => messages.some(item => item.type === 'error'));
            await first.locator('.dataloadRun').click();
            assert.deepEqual(await page.evaluate(() => requests.map(request => request.method)), ['PUT']);
            assert.equal(await page.locator('#analyticsDialogContainer').count(), 0);
            await page.locator('#dataloadCancelButton').click();
            await openDataloadEntry(page, 1);
            assert.equal(await page.locator('#dataloadName').inputValue(), 'Edited');
        }
        await first.locator('.dataloadTest').click();
        await page.locator('#analyticsDialogContainer td').getByText('Berlin').waitFor();
        assert.equal(await page.evaluate(() => requests.at(-1).url), 'apps/analytics/dataload/simulate');
        await page.locator('#analyticsDialogBtnGo').click();
        await openDataloadEntry(page, 2);
        const mapping = second.locator('[data-flexible-column-ref]');
        assert.equal(await mapping.count(), 0, 'Another job’s preview must not create this mapping');
        await second.locator('.dataloadTest').click();
        await page.locator('#analyticsDialogContainer td').getByText('Berlin').waitFor();
        assert.equal(await mapping.inputValue(), '0', 'The first test run must populate the mapping editor');
        await page.locator('#analyticsDialogBtnGo').click();
        await page.locator('#dataloadUpdateButton').click();
        assert.equal(await page.evaluate(() => requests.at(-1).body.storageMapping.columns[0].column), 'c_1');
        await page.evaluate(() => finishSave(true));
        await openDataloadEntry(page, 3);
        assert.equal(await page.locator('#delete').isVisible(), false);
        assert.equal(await page.locator('#dataloadUpdateButton').isDisabled(), true);
        await page.locator('#dataloadDetail summary').click();
        assert.equal(await page.locator('#dataloadCopyButton').isDisabled(), true);
        assert.equal(await page.locator('#dataloadDeleteButton').isEnabled(), true);

        await page.evaluate(() => {
            const loads = OCA.Analytics.Dataset.Dataload;
            OCA.Analytics.currentDataset = 11;
            OCA.Analytics.currentDatasetType = OCA.Analytics.TYPE_INTERNAL_DB;
            OCA.Analytics.Variables = {filter: () => {}};
            OCA.Analytics.Datasource.loadMetadata = () => new Promise((resolve, reject) => { window.rejectMetadata = reject; });
            loads.fetchJson = async url => url.includes('?datasetId=')
                ? {dataloads: [{id: 4, dataset: 11, datasource: 0, name: 'Deletion', option: '{}'}]}
                : {dimension1: 'Product', dimension2: 'Country'};
            loads.tabContainerDataload();
        });
        await openDataloadEntry(page, 4);
        await page.locator('#filterValue').fill('keep this edit');
        await page.evaluate(() => rejectMetadata(new Error('Metadata unavailable')));
        assert.equal(await page.locator('#filterValue').inputValue(), 'keep this edit');
        assert.equal(await page.locator('#createDataloadButton').isDisabled(), true);
        assert.equal(await page.locator('#createDataDeletionButton').isEnabled(), true);
        assert.equal(await page.locator('#dataloadUpdateButton').isEnabled(), true);
        assert.equal(await page.locator('#filterValue').isVisible(), true);
        await assertNoPageErrors(page);
        console.log('PASS: load selection keeps replacement, scheduling and execution tied to the submitted job');
    } finally {
        await browser.close();
    }
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
