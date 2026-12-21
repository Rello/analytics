/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const {testNavigationDeletion} = require('./fixtures/navigationDeletion');
testNavigationDeletion('91', false).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
