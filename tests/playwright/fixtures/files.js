/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {fixtureApi} = require('./reports');

async function uploadFileFixture(page, name, contents, contentType) {
    assert.match(name, /^[\w-][\w.-]*$/, 'Expected a single fixture filename');
    const file = await page.evaluate(name => ({
        url: new URL(OC.linkToRemote('dav/files/') + encodeURIComponent(OC.currentUser) + '/' + name, location.href).href,
        headers: {requesttoken: OC.requestToken, 'OCS-APIREQUEST': 'true'},
    }), name);
    const response = await page.request.put(file.url, {
        headers: {...file.headers, 'If-None-Match': '*', 'Content-Type': contentType},
        data: contents, maxRedirects: 0,
    });
    // A replacement or redirect never grants ownership of the path for cleanup.
    assert.equal(response.status(), 201, 'Could not create fixture ' + name);
    if (response.headers().etag) file.headers['If-Match'] = response.headers().etag;
    return file;
}

async function deleteFileFixture(page, file) {
    const response = await page.request.delete(file.url, {headers: file.headers, maxRedirects: 0});
    assert.equal(response.status(), 204, 'Could not remove fixture ' + file.url);
}

async function importCsvFixture(page, datasetId, contents) {
    const name = 'analytics-' + randomUUID() + '.csv';
    const file = await uploadFileFixture(page, name, contents, 'text/csv');
    try {
        return await fixtureApi(page, 'data/importFile', 'POST', {reportId: datasetId, isDataset: true, path: '/' + name});
    } finally {
        await deleteFileFixture(page, file);
    }
}

module.exports = {uploadFileFixture, deleteFileFixture, importCsvFixture};
