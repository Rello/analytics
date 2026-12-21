/**
 * Analytics
 *
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {launchBrowser} = require('./browser');
const {
  buildScenarioConfig,
  ensureAnalyticsLoaded,
  attachPageIssueListeners,
  createCapture,
  openNavigationShareDialog,
} = require('./common');
const {createReportFixture, closeScenario} = require('./fixtures/reports');

const config = buildScenarioConfig('50');
const reportName = 'Playwright share ' + randomUUID();
const sharePassword = randomUUID();

function shareResponse(page, method, suffix = '') {
  return page.waitForResponse(response => response.request().method() === method
    && new URL(response.url()).pathname.endsWith('/apps/analytics/share' + suffix));
}

// Every mutation rebuilds the dialog and fetches the list again. Check both responses.
async function changeShare(page, reportId, action, method, shareId) {
  const [write, read] = await Promise.all([
    shareResponse(page, method, shareId ? '/' + shareId : ''),
    shareResponse(page, 'GET', '/report/' + reportId),
    action.click(),
  ]);
  assert.equal(write.status(), 200);
  assert.equal(await write.json(), true);
  assert.equal(read.status(), 200);
  return read.json();
}

async function openShareRowMenu(row) {
  await row.locator('#moreIcon').click();
  const menu = row.locator('.popovermenu.menu');
  await menu.waitFor({state: 'visible'});
  return menu;
}

async function submitPassword(visitor, password) {
  await visitor.locator('#password').fill(password);
  const [response] = await Promise.all([
    visitor.waitForResponse(r => r.request().method() === 'POST'
      && new URL(r.url()).pathname.includes('/apps/analytics/p/')),
    visitor.locator('#password-submit').click(),
  ]);
  return response.status();
}

async function checkPublicData(visitor, dataUrl, expectedStatus) {
  const requesttoken = await visitor.evaluate(() => document.head.dataset.requesttoken || window.OC?.requestToken);
  const response = await visitor.request.get(dataUrl, {
    headers: {requesttoken, 'OCS-APIREQUEST': 'true'},
    maxRedirects: 0,
  });
  assert.equal(response.status(), expectedStatus, 'Public report data access');
  if (expectedStatus === 200) {
    const report = await response.json();
    assert.equal(report.options.name, reportName);
    assert.ok(report.data.some(row => row[0] === 'Top N' && Number(row[2]) === 5));
  }
}

async function checkReport(visitor, canNavigate) {
  await visitor.locator('#reportHeader').waitFor({state: 'visible'});
  assert.equal((await visitor.locator('#reportHeader').innerText()).trim(), reportName);
  await visitor.locator('#tableContainer tbody tr').filter({hasText: 'Top N'}).waitFor();
  assert.equal(await visitor.locator('#menuBar').isVisible(), canNavigate);
  assert.equal(await visitor.locator('#addFilterIcon').isVisible(), canNavigate);
}

function checkRevokedLink(response, link) {
  assert.ok([302, 303].includes(response.status()), 'Invalid share must redirect, got HTTP ' + response.status());
  const login = new URL(response.headers().location, link);
  assert.equal(login.origin, link.origin);
  assert.match(login.pathname, /\/login\/?$/);
  assert.match(login.searchParams.get('redirect_url'), /\/apps\/analytics\/?$/);
}

(async () => {
  const browser = await launchBrowser();
  const page = await browser.newPage({viewport: config.viewport});
  const issues = [];
  attachPageIssueListeners(page, issues);
  try {
    await ensureAnalyticsLoaded(page, config);
    const {reportId} = await createReportFixture(page, reportName, {seed: true});
    const [initial] = await Promise.all([
      shareResponse(page, 'GET', '/report/' + reportId),
      openNavigationShareDialog(page, reportName),
    ]);
    assert.deepEqual(await initial.json(), [], 'New report must have no shares');
    assert.equal(await page.locator('#shareItemId').inputValue(), String(reportId));
    const original = await changeShare(page, reportId, page.locator('#newLinkShare'), 'POST');
    assert.equal(original.length, 1);
    const onlyNewLink = links => {
      assert.deepEqual(links.filter(link => link.id === original[0].id), original, 'The older link changed');
      const added = links.filter(link => link.id !== original[0].id);
      assert.equal(added.length, 1);
      return added[0];
    };
    const links = await changeShare(page, reportId, page.locator('#newLinkShare'), 'POST');
    const shareId = Number(onlyNewLink(links).id);
    assert.ok(Number.isSafeInteger(shareId) && shareId > 0);
    const row = page.locator('#linkShareList li[data-id="' + shareId + '"]');
    const menu = await openShareRowMenu(row);
    await menu.locator('label[for^="showPassword"]').click();
    await row.locator('input.linkPassText[type="password"]').fill(sharePassword);
    const protectedLink = onlyNewLink(await changeShare(page, reportId, row.locator('#linkPassSubmit'), 'PUT', shareId));
    assert.equal(Number(protectedLink.id), shareId);
    assert.equal(protectedLink.pass, true);
    assert.equal(Number(protectedLink.permissions), 1);

    // Keep the visitor separate from the owner, including cookies and local storage.
    const visitor = await browser.newPage({viewport: config.viewport});
    attachPageIssueListeners(visitor, issues);
    const href = await row.locator('#shareOpenDirect').getAttribute('href');
    const link = new URL(href, page.url());
    assert.equal(link.origin, new URL(config.baseUrl).origin);
    assert.ok(link.pathname.endsWith('/apps/analytics/p/' + protectedLink.token));
    const dataUrl = link.href.replace('/apps/analytics/p/', '/apps/analytics/data/public/');
    await visitor.goto(link.href);
    await visitor.locator('fieldset.warning .warning-info').waitFor();
    assert.equal(await visitor.locator('#reportHeader').count(), 0);
    await checkPublicData(visitor, dataUrl, 404);
    const blank = await visitor.request.post(link.href, {form: {password: ''}, maxRedirects: 0});
    assert.equal(blank.status(), 200, 'A blank password must keep the password prompt');
    await checkPublicData(visitor, dataUrl, 404);
    assert.equal(await submitPassword(visitor, 'incorrect'), 200);
    await visitor.locator('fieldset.warning div.warning').waitFor();
    assert.equal(await visitor.locator('#reportHeader').count(), 0);
    await checkPublicData(visitor, dataUrl, 404);

    assert.ok([302, 303].includes(await submitPassword(visitor, sharePassword)), 'Successful login must redirect');
    await checkReport(visitor, false);
    await checkPublicData(visitor, dataUrl, 200);
    await createCapture(visitor, config)('public_share_restricted');

    const permissionMenu = await openShareRowMenu(row);
    const enabled = onlyNewLink(await changeShare(page, reportId,
      permissionMenu.locator('label[for^="shareEditing"]'), 'PUT', shareId));
    assert.equal(Number(enabled.id), shareId);
    assert.equal(Number(enabled.permissions), 2);
    assert.equal(enabled.pass, true);
    assert.equal(await row.locator('input[id^="shareEditing"]').isChecked(), true);
    await visitor.reload();
    await checkReport(visitor, true);
    await createCapture(visitor, config)('public_share_navigation');

    const deleteMenu = await openShareRowMenu(row);
    assert.deepEqual(await changeShare(page, reportId, deleteMenu.locator('#deleteShareIcon'), 'DELETE', shareId), original);
    await row.waitFor({state: 'detached'});
    await checkPublicData(visitor, dataUrl, 404);
    const fresh = await browser.newContext();
    checkRevokedLink(await fresh.request.get(link.href, {maxRedirects: 0}), link);
    checkRevokedLink(await fresh.request.get(link.href.replace('/p/', '/pm/'), {maxRedirects: 0}), link);
    checkRevokedLink(await fresh.request.post(link.href, {form: {password: sharePassword}, maxRedirects: 0}), link);
    await fresh.close();
    assert.deepEqual(issues, []);
  } catch (error) {
    await createCapture(page, config)('failure_state').catch(() => {});
    throw error;
  } finally {
    // Deleting this scenario's report also revokes its link on early failures.
    await closeScenario(page, browser);
  }
  console.log(JSON.stringify({scriptId: config.scriptId, status: 'PASS', reportName}));
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
