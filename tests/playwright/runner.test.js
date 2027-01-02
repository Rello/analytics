/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {scenarios} = require('./scenarios');
const {selectScenarios, scenarioResult, runSuite} = require('./full_regression');
const {assertRemoved, cleanupFixtures, closeScenario, trackFixture} = require('./fixtures/reports');
const {clickFirst, createCapture} = require('./common');

test('captures wait for the splash to clear, but failures can show a stuck splash', async () => {
  const events = [];
  let stuck = false;
  const page = {
    locator: selector => ({
      waitFor: async ({state}) => {
        assert.equal(selector, '#app-splash-screen');
        assert.equal(state, 'hidden');
        if (stuck) throw new Error('splash timeout');
        events.push('hidden');
      },
    }),
    screenshot: async () => events.push('screenshot'),
  };
  const capture = createCapture(page, {artifactRoot: __dirname, artifactFlat: true, artifactPrefix: 'test'});
  await capture('sales_ranking');
  assert.deepEqual(events, ['hidden', 'screenshot']);
  stuck = true;
  await assert.rejects(capture('sales_raw_data'), /splash timeout/);
  await capture('failure');
  await capture('failure_state');
  assert.deepEqual(events, ['hidden', 'screenshot', 'screenshot', 'screenshot']);
});

test('each script and command belongs to exactly one scenario', () => {
  const infrastructure = ['accessibility_profiles.js', 'browser.js', 'common.js', 'full_regression.js',
    'layout.js', 'runner.test.js', 'scenarios.js'];
  const files = fs.readdirSync(__dirname).filter(f => f.endsWith('.js') && !infrastructure.includes(f));
  assert.deepEqual(scenarios.map(s => s.script).sort(), files.sort());
  const commands = scenarios.flatMap(s => [s.id, ...s.aliases]);
  assert.equal(new Set(commands).size, commands.length);
  for (const {group} of scenarios) assert.ok(['local', 'connected', 'remote', 'manual', 'isolated'].includes(group));
  assert.deepEqual(scenarios.filter(s => s.group === 'manual').map(s => s.id),
    ['panorama_legacy_layout', 'setup_business_demo']);
  assert.deepEqual(selectScenarios('isolated').map(s => s.id), ['57', '58', '59', '60']);
  assert.deepEqual(selectScenarios('full'), scenarios.filter(s => !['manual', 'isolated'].includes(s.group)));
  assert.deepEqual(selectScenarios('local').map(s => s.id), [
    '24', '34', '35', '36', '52', '53',
  ]);
  assert.equal(selectScenarios('full', '45')[0].id, '45');
  assert.throws(() => selectScenarios('full', 'missing'));
});

test('functional scenarios use matching numeric IDs and filenames in execution order', () => {
  let previous = 0;
  for (const {id, group, script} of scenarios) {
    if (group === 'manual' || id === 'accessibility') {
      assert.doesNotMatch(script, /^\d/);
      continue;
    }
    assert.match(id, /^\d{2}$/, script);
    assert.ok(script.startsWith(id + '_'), script);
    assert.ok(Number(id) > previous, script + ' is out of order');
    previous = Number(id);
  }
  assert.equal(selectScenarios('full').at(-1).id, 'accessibility');
  assert.equal(selectScenarios('connected', 'classic_writes')[0].id, '15');
  assert.equal(selectScenarios('local', 'chart-touch-tooltip')[0].id, '34');
  assert.throws(() => selectScenarios('local', 'datasource_preview'));
});

test('fail closed on malformed output, child errors and failed warning exits', () => {
  const parse = (stdout, code = 0, id = '10') => scenarioResult({id}, {code, stdout, stderr: 'child diagnostic'});
  for (const bad of ['', 'null', '[]', '{}', 'PASS something', '{"status":"SKIP"}', '{"status":"UNKNOWN"}',
    'PASS:', 'PASS: done\n{"status":"FAIL"}', '{"status":"SKIP","reason":" "}',
    '{"status":"PASS","issues":["pageerror: exception"]}', '{"status":"PASS","obviousError":true}']) {
    assert.equal(parse(bad).status, 'FAIL', bad);
  }
  assert.equal(parse('PASS: example').status, 'PASS');
  assert.equal(parse('PASS: example', 1).status, 'FAIL');
  assert.equal(parse('{"status":"SKIP","reason":"provider disabled"}').status, 'SKIP');
  const advisory = '{"status":"WARN","issues":["layout: text clipped"]}';
  assert.equal(parse(advisory, 0, 'accessibility').status, 'WARN');
  const failed = parse(advisory, 1, 'accessibility');
  assert.equal(failed.status, 'FAIL');
  assert.match(failed.issues.at(-1), /child diagnostic/);
  assert.equal(parse('{"status":"WARN","issues":["pageerror: exception"]}', 0, 'accessibility').status, 'FAIL');
});

test('a failed child cannot suppress later scenarios or be masked by a later pass', async () => {
  const result = await runSuite([{id: '10'}, {id: '11'}, {id: '52'}], async ({id}) => {
    if (id === '10') throw new Error('spawn failed');
    if (id === '11') return {code: 1, stdout: '{"status":"WARN"}', stderr: 'failure'};
    return {code: 0, stdout: 'PASS: assets'};
  });
  assert.equal(result.status, 'FAIL');
  assert.deepEqual(result.scenarios.map(s => [s.id, s.status]), [['10', 'FAIL'], ['11', 'FAIL'], ['52', 'PASS']]);
});

test('a missing prerequisite stays visible alongside successful scenarios', async () => {
  const result = await runSuite([{id: '28'}, {id: '29'}], async ({id}) => ({
    code: 0, stdout: id === '28' ? '{"status":"SKIP","reason":"translation disabled"}' : 'PASS: grouping',
  }));
  assert.equal(result.status, 'PARTIAL');
  assert.deepEqual(result.counts, {PASS: 1, SKIP: 1, WARN: 0, FAIL: 0});
  assert.equal(result.scenarios[0].reason, 'translation disabled');
});

function fixturePage(respond) {
  return {
    evaluate: async () => ({base: 'https://test.invalid/', headers: {}}),
    request: {fetch: async (url, {method}) => {
      const {status = 200, body} = respond(method, new URL(url).pathname);
      return {ok: () => status === 200, status: () => status, json: async () => body};
    }},
  };
}

test('a cleanup cannot target an invalid ID, another page or an already removed fixture', async () => {
  const calls = [];
  const page = fixturePage((method, path) => {
    calls.push([method, path]);
    return {body: [{id: 5}]};
  });
  for (const id of [true, false, null, [], [5], 0, -1, 1.2, ' 5', '5e0', '9007199254740992']) {
    await assert.rejects(trackFixture(page, 'report', id), /Invalid created/);
  }
  await assert.rejects(assertRemoved(page, 'report', 5), /test-owned/);
  const id = await trackFixture(page, 'report', '7');
  await cleanupFixtures(fixturePage(() => assert.fail('unexpected request')));
  await assertRemoved(page, 'report', id);
  await cleanupFixtures(page);
  assert.deepEqual(calls, [['GET', '/report']]);
});

test('cleanup continues after a failed delete, closes the browser and only retries outstanding IDs', async () => {
  const calls = [];
  let closed = false;
  const page = fixturePage((method, path) => {
    assert.equal(method, 'DELETE');
    calls.push(path);
    return calls.length === 1 ? {status: 403} : {body: true};
  });
  await trackFixture(page, 'report', 8);
  await trackFixture(page, 'dataset', 6);
  await assert.rejects(closeScenario(page, {close: async () => { closed = true; }}),
    error => error instanceof AggregateError && error.errors[0].message.includes('HTTP 403'));
  assert.equal(closed, true);
  assert.deepEqual(calls, ['/report/8', '/dataset/6']);
  await cleanupFixtures(page);
  assert.deepEqual(calls, ['/report/8', '/dataset/6', '/report/8']);
});

test('a post-click timeout cannot repeat a write through a fallback selector', async () => {
  const clicks = [];
  const page = {
    locator: selector => ({first: () => ({count: async () => 1, click: async () => clicks.push(selector)})}),
    waitForLoadState: async () => { throw new Error('timed out after click'); },
  };
  await assert.rejects(clickFirst(page, ['#save', '.save'], 'save'), /timed out after click/);
  assert.deepEqual(clicks, ['#save']);
});
