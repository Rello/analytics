/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const {chromium} = require('playwright');

// A standalone script owns Chromium. Suite children own a connection and fresh
// contexts only. Closing the connection releases all contexts created by it.
function launchBrowser() {
  const endpoint = process.env.ANALYTICS_BROWSER_WS;
  return endpoint ? chromium.connect(endpoint) : chromium.launch({headless: process.env.HEADLESS !== 'false'});
}

// Assertion-style scripts do not collect a structured issues list.
async function assertNoPageErrors(page) {
  const errors = await page.pageErrors();
  if (errors.length) throw new AggregateError(errors, 'Uncaught page exception');
}

module.exports = {launchBrowser, assertNoPageErrors};
