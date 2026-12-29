/**
 * SPDX-FileCopyrightText: 2026 Marcel Scherello
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const fs = require('node:fs/promises');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {scenarios} = require('./scenarios');

function matchesCommand(scenario, command) {
  return scenario.id === command || scenario.aliases.includes(command);
}

function selectScenarios(command, startAt) {
  const full = ['full', 'regression', 'full-1x-2x'].includes(command);
  const selected = scenarios.filter(s => full ? !['manual', 'isolated'].includes(s.group) : s.group === command);
  if (!selected.length || command === 'manual') throw new Error('Unknown suite: ' + command);
  if (!startAt) return selected;
  const start = selected.findIndex(s => matchesCommand(s, startAt));
  if (start === -1) throw new Error('Unknown starting scenario: ' + startAt);
  return selected.slice(start);
}

function scenarioResult({id}, {code, stdout, stderr}) {
  const output = stdout.trim();
  let result;
  try {
    result = /^PASS: [^\r\n]+$/.test(output) ? {status: 'PASS'} : JSON.parse(output);
    if (!['PASS', 'FAIL', 'SKIP', 'WARN'].includes(result.status)
        || (result.issues !== undefined && !Array.isArray(result.issues))
        || (result.status === 'SKIP' && (typeof result.reason !== 'string' || !result.reason.trim()))) {
      throw new Error('Invalid result');
    }
  } catch {
    result = {status: 'FAIL', issues: ['Invalid or missing result: ' + output.slice(0, 1000)]};
  }
  const issues = [...(result.issues || [])];
  if (result.error) issues.push(result.error);
  if (code !== 0) issues.push('Child exit ' + code + ': ' + stderr.trim());
  // Only explicitly reported layout diagnostics can be advisory.
  const advisory = id === 'accessibility' && result.status === 'WARN' && issues.length > 0
    && issues.every(issue => String(issue).startsWith('layout:'));
  const failed = code !== 0 || result.error || result.obviousError
    || (!advisory && (issues.length > 0 || result.status === 'WARN'));
  return {id, status: failed ? 'FAIL' : result.status, reason: result.reason, finalUrl: result.finalUrl, issues};
}

function runChild(scenario, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, scenario.script)], {
      env: {...process.env, ...env, ARTIFACT_FLAT: '1', ARTIFACT_PREFIX: path.basename(scenario.script, '.js')},
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', code => resolve({code, stdout, stderr}));
  });
}

async function runSuite(selected, child, report = () => {}) {
  const results = [];
  for (const scenario of selected) {
    const started = Date.now();
    let result;
    try {
      result = scenarioResult(scenario, await child(scenario));
    } catch (error) {
      result = {id: scenario.id, status: 'FAIL', issues: [error.message]};
    }
    result.durationMs = Date.now() - started;
    results.push(result);
    report(result);
  }
  const counts = {PASS: 0, WARN: 0, SKIP: 0, FAIL: 0};
  for (const result of results) counts[result.status]++;
  const status = counts.FAIL ? 'FAIL' : counts.SKIP ? 'PARTIAL' : counts.WARN ? 'WARN' : 'PASS';
  return {status, counts, scenarios: results};
}

async function main(command = 'full') {
  const single = scenarios.find(s => matchesCommand(s, command));
  if (single) {
    require('./' + single.script);
    return;
  }
  const selected = selectScenarios(command, process.env.PLAYWRIGHT_START);
  const artifactDir = process.env.ARTIFACT_DIR || path.join(__dirname, '../ui-artifacts');
  await fs.mkdir(artifactDir, {recursive: true});
  const {chromium} = require('playwright');
  const server = await chromium.launchServer({host: '127.0.0.1', headless: process.env.HEADLESS !== 'false'});
  try {
    const result = await runSuite(selected, scenario => runChild(scenario, {
      ANALYTICS_BROWSER_WS: server.wsEndpoint(), ARTIFACT_DIR: artifactDir,
    }), row => {
      console.error('Scenario ' + row.id + ': ' + row.status + ' (' + row.durationMs + ' ms)');
      if (row.reason) console.error(row.reason);
      if (row.issues.length) console.error(row.issues.join('\n'));
    });
    const summary = JSON.stringify({scriptId: command, artifactDir, ...result}, null, 2);
    await fs.writeFile(path.join(artifactDir, 'results.json'), summary + '\n');
    console.log(summary);
    if (result.status === 'FAIL') process.exitCode = 1;
  } finally {
    await server.close();
  }
}

if (require.main === module) {
  main(process.argv[2]).catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = {selectScenarios, scenarioResult, runSuite};
