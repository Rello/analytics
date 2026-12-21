// SPDX-FileCopyrightText: 2026 Marcel Scherello
// SPDX-License-Identifier: AGPL-3.0-or-later

async function settings(page, section) {
  const url = new URL(page.url());
  url.pathname = url.pathname.replace(/\/apps\/analytics.*$/, '/settings/user/' + section);
  url.search = url.hash = '';
  await page.goto(url.href, {waitUntil: 'domcontentloaded'});
  if (section === 'theming') {
    await fontSwitch(page).waitFor({state: 'attached'});
  } else {
    await page.locator('#account-setting-language').waitFor();
    await page.waitForFunction(() => document.getElementById('account-setting-language')
      ?.parentElement.querySelector('.vs__selected')?.textContent.trim());
  }
}

function fontSwitch(page) {
  const preview = page.locator('.theming__preview-description').filter({ hasText: 'OpenDyslexic' });
  return preview.locator('input[type=checkbox]');
}

async function changeFont(page, enabled) {
  if (!page.url().endsWith('/settings/user/theming')) await settings(page, 'theming');
  const toggle = fontSwitch(page);
  if (await toggle.isChecked() === enabled) return;
  const [saved] = await Promise.all([
    page.waitForResponse(response => response.request().method() === (enabled ? 'PUT' : 'DELETE')
      && new URL(response.url()).pathname.includes('/apps/theming/api/v1/theme/')),
    toggle.evaluate(input => input.click()),
  ]);
  if (!saved.ok()) throw new Error('Font setting returned HTTP ' + saved.status());
  await page.reload({waitUntil: 'domcontentloaded'});
  if (await fontSwitch(page).isChecked() !== enabled) throw new Error('Font setting did not persist');
}

async function changeLanguage(page, code, label) {
  if (!page.url().endsWith('/settings/user/language-locale')) await settings(page, 'language-locale');
  if (await page.locator('html').getAttribute('lang') === code) return;
  await page.locator('#account-setting-language').click();
  const options = page.getByRole('option');
  await options.first().waitFor();
  const index = (await options.allTextContents()).findIndex(text => text.trim() === label);
  if (index < 0) throw new Error('Language unavailable: ' + label);
  await options.nth(index).click({ timeout: 5000 });
  await page.locator('html[lang="' + code + '"]').waitFor({ state: 'attached', timeout: 10000 });
}

async function prepareProfile(page, profile) {
  if (profile === 'dyslexia') {
    await settings(page, 'theming');
    const original = await fontSwitch(page).isChecked();
    return enabled => changeFont(page, enabled || original);
  }
  if (profile === 'rtl') {
    await settings(page, 'language-locale');
    const code = await page.locator('html').getAttribute('lang');
    const label = await page.locator('#account-setting-language').evaluate(input =>
      input.parentElement.querySelector('.vs__selected').textContent.trim());
    return enabled => changeLanguage(page, enabled ? 'ar' : code, enabled ? 'اللغة العربية' : label);
  }
}

module.exports = { prepareProfile };
