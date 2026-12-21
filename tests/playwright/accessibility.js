// SPDX-FileCopyrightText: 2026 Marcel Scherello
// SPDX-License-Identifier: AGPL-3.0-or-later

const fs = require('fs/promises');
const path = require('path');
const {launchBrowser, assertNoPageErrors} = require('./browser');
const { inspectLayout, annotate } = require('./layout');
const { prepareProfile } = require('./accessibility_profiles');
const axe = require('axe-core');
const { artifactDir, buildScenarioConfig, createCapture, ensureAnalyticsLoaded, waitForIdle } = require('./common');

const config = buildScenarioConfig('accessibility');
// Keep the paired screenshots and JSON reports together in full runs too.
config.artifactFlat = false;

const failures = new Set();
const scans = [];

async function findPage(page, route, id, preferred) {
  if (id && !/^\d+$/.test(id)) throw new Error('Expected a numeric Analytics ID');
  const links = page.locator(`#navigationDatasets a[draggable=true][href*="/${route}/"]`);
  const demo = links.filter({ hasText: preferred });
  let matches = links;
  if (id) matches = links.and(page.locator(`[data-id="${id}"]`));
  else if (await demo.count()) matches = demo;
  if (!await matches.count()) throw new Error('No matching navigation entry for ' + route + '/' + (id || ''));
  return matches.first().evaluate(a => a.href);
}

async function scan(page, name, background) {
  // The chart can be visible to Playwright while the splash covers the entire app.
  await page.locator('#app-splash-screen').waitFor({ state: 'hidden', timeout: 10000 });
  await page.waitForFunction(() => !document.getAnimations().some(animation =>
    animation.playState === 'running' && animation.effect.getComputedTiming().endTime < 5000
  ), null, { timeout: 10000 });
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.waitForFunction(() => {
    const charts = Object.values(window.Chart?.instances || {});
    return charts.every(chart => !chart.canvas?.getClientRects().length || !Chart.animator.running(chart));
  }, null, { timeout: 10000 });
  const display = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    direction: getComputedStyle(document.querySelector('#app-content')).direction,
    font: getComputedStyle(document.querySelector('#app-content')).fontFamily,
    fonts: [...document.fonts].filter(f => /dyslex/i.test(f.family)).map(f => f.status),
  }));
  if (name.startsWith('rtl-') && (display.lang !== 'ar' || display.direction !== 'rtl')) throw Error(JSON.stringify(display));
  if (name.startsWith('dyslexia-') && (!/dyslex/i.test(display.font) || !display.fonts.includes('loaded'))) throw Error(JSON.stringify(display));
  if (!await page.evaluate(() => !!window.axe)) await page.evaluate(axe.source);
  const results = await page.evaluate(() => window.axe.run({
    include: ['#app-navigation', '#app-content'],
  }, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
  }));
  const { violations, incomplete, passes, testEngine } = results;
  if (!passes.length && !violations.length) throw new Error(name + ' had no applicable checks');
  // Wait for paint after responsive layout and font changes, especially in the drawer.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await createCapture(page, config)(name);
  const layout = await page.evaluate(inspectLayout);
  const annotated = path.join(artifactDir(config), name + '-annotated.png');
  if (layout.warnings.length || violations.length) {
    await annotate(page, annotated, layout.warnings, violations);
  } else {
    await fs.rm(annotated, { force: true });
  }
  await fs.writeFile(path.join(artifactDir(config), name + '.json'),
    JSON.stringify({ name, layout, display, url: page.url(), background, testEngine, violations, incomplete, passedRules: passes.map(rule => rule.id) }, null, 2));
  scans.push({ name, warnings: layout.warnings.length, passed: passes.length, incomplete: incomplete.length, failed: violations.length });
  for (const rule of violations) {
    for (const node of rule.nodes) failures.add(rule.id + ' ' + node.target.join(' '));
  }
  if (violations.length) process.exitCode = 1;
}

(async () => {
  const browser = await launchBrowser();
  try {
    for (const profile of ['light', 'dark', 'dyslexia', 'rtl']) {
      const colorScheme = profile === 'dark' ? 'dark' : 'light';
      const page = await browser.newPage({ viewport: config.viewport, colorScheme, reducedMotion: 'reduce' });
      await ensureAnalyticsLoaded(page, config);
      const change = await prepareProfile(page, profile);
      try {
        if (change) {
          await change(true);
          await ensureAnalyticsLoaded(page, config);
        }
        await page.locator('#overviewButton').waitFor();
        const background = await page.evaluate(() => {
          const probe = document.createElement('div');
          probe.style.backgroundColor = 'var(--color-main-background)';
          document.body.append(probe);
          const color = getComputedStyle(probe).backgroundColor;
          probe.remove();
          return color;
        });
        const rgb = background.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
        if (!rgb || (rgb.slice(1).map(Number).reduce((a, b) => a + b) < 384) !== (colorScheme === 'dark')) {
          throw new Error('Expected ' + profile + ' theme, got ' + background + '. Check system theme settings.');
        }
        const targets = [
          {
            name: 'report',
            url: await findPage(page, 'r', process.env.AXE_REPORT_ID, /sales ranking/i),
            ready: '#chartContainer canvas:visible, #tableContainer tbody tr:visible',
          },
          {
            name: 'panorama',
            url: await findPage(page, 'pa', process.env.AXE_PANORAMA_ID, /Business performance/i),
            ready: '#panoramaPages canvas:visible, #panoramaPages table:visible',
          },
        ];
        await scan(page, profile + '-overview', background);
        await page.setViewportSize({ width: 390, height: 844 });
        await page.locator('#mobileNavigationToggle').click();
        await page.locator('#app-navigation.analytics-mobile-navigation-open').waitFor();
        await scan(page, profile + '-navigation', background);
        await page.setViewportSize(config.viewport);
        for (const { name, ready, url } of targets) {
          await page.goto(url);
          await page.locator(ready).first().waitFor({ timeout: 15000 });
          await waitForIdle(page, 3000);
          if (name === 'panorama') {
            await page.waitForFunction(() => OCA.Analytics.PanoramaFilters.state?.renders.size === 0);
          }
          await scan(page, profile + '-' + name, background);
        }
      } finally {
        if (change) await change(false);
      }
      await assertNoPageErrors(page);
      await page.close();
    }
    console.log(JSON.stringify({
      scriptId: config.scriptId,
      status: failures.size ? 'FAIL' : scans.some(scan => scan.warnings) ? 'WARN' : 'PASS',
      issues: [...failures, ...scans.filter(scan => scan.warnings).map(scan =>
        'layout: ' + scan.name + ' (' + scan.warnings + ' warnings)')],
      scans,
      artifactDir: artifactDir(config),
    }, null, 2));
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.log(JSON.stringify({ scriptId: config.scriptId, status: 'FAIL', issues: [...failures], error: error.stack }));
  process.exitCode = 1;
});
