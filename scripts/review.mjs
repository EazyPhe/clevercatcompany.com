import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { createRequire } from 'node:module';
import { platform, release } from 'node:os';

const required = ['CC-01', 'CC-02', 'CC-03', 'CC-04', 'CC-05', 'CC-06'];
const selected = process.argv.slice(2);
if (selected.length > 1 || (selected.length && !required.includes(selected[0]))) {
  throw new Error('Use npm run review, or npm run review -- CC-01 through CC-06 for a single diagnostic.');
}
const expected = selected.length ? selected : required;
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const require = createRequire(import.meta.url);
const timestamp = new Date().toISOString();
const dist = resolve('dist');
await readFile(join(dist, 'index.html')).catch(() => { throw new Error('Run npm run build from the repository root first.'); });
const reviewRoot = resolve('docs/review/w1-runs');
await mkdir(reviewRoot, { recursive: true });
const dir = await mkdtemp(join(reviewRoot, timestamp.replace(/[:.]/g, '-') + '-'));
const save = (name, data) => writeFile(join(dir, name), JSON.stringify(data, null, 2) + '\n');

async function manifest(directory) {
  const rows = [];
  for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
    const file = join(directory, entry.name);
    if (entry.isDirectory()) rows.push(...await manifest(file));
    else if (entry.isFile()) rows.push({ path: relative(dist, file).split(sep).join('/'), sha256: sha256(await readFile(file)) });
  }
  return rows;
}

const files = await manifest(dist);
const build = sha256(JSON.stringify(files));
await save('dist-manifest.json', files);
const port = Number(process.env.W1_PORT || 4371);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('W1_PORT must be a valid port.');
const baseURL = 'http://127.0.0.1:' + port;
const args = [require.resolve('@playwright/test/cli'), 'test', '--config=tests/playwright.config.mjs'];
if (selected.length) args.push('--grep', '^.*' + selected[0] + ' ');
const result = spawnSync(process.execPath, args, {
  stdio: 'inherit',
  env: { ...process.env, W1_OUTPUT: dir, W1_BASE_URL: baseURL, W1_BUILD: build.slice(0, 12) },
});

const issues = [];
let report = {};
try { report = JSON.parse(await readFile(join(dir, 'playwright.json'), 'utf8')); }
catch { issues.push('Playwright JSON report missing or unreadable'); }
function specs(suites = []) {
  return suites.flatMap(suite => [...(suite.specs || []), ...specs(suite.suites)]);
}
const cases = specs(report.suites).flatMap(spec => spec.tests.map(test => ({
  id: spec.title.split(' ')[0], results: test.results.map(result => result.status),
})));
if (JSON.stringify(cases.map(item => item.id).sort()) !== JSON.stringify(expected)) issues.push('Required case IDs differ from discovery');
if (cases.some(item => item.results.length !== 1 || item.results[0] !== 'passed')) issues.push('A required case did not pass exactly once');
if (result.status !== 0 || result.error || report.errors?.length) issues.push('Browser runner failed');
const artifacts = {
  'CC-01': ['home-1440x900-desktop', 'home-360x800-closed', 'home-360x800-open'],
  'CC-02': ['work-1440x900-connected'],
  'CC-06': ['home-768x1024-tablet', 'home-360x800-full'],
};
const evidence = expected.flatMap(id => (artifacts[id] || []).map(label => 'clevercat-' + label + '-' + build.slice(0, 12) + '.png'));
if (expected.includes('CC-05')) evidence.push('links.json');
const hashes = {};
for (const name of evidence) {
  try {
    const bytes = await readFile(join(dir, name));
    if (!bytes.length) throw new Error();
    hashes[name] = sha256(bytes);
  } catch { issues.push('Missing or empty evidence: ' + name); }
}
let browser = null;
try { browser = JSON.parse(await readFile(join(dir, 'browser.json'), 'utf8')); }
catch { issues.push('Browser identity missing'); }
const revision = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' });
const tree = spawnSync('git', ['--no-optional-locks', 'status', '--porcelain=v1'], { encoding: 'utf8' });
const gitObserved = revision.status === 0 && tree.status === 0;
if (!gitObserved) issues.push('Could not identify the Git source and working tree');
const passed = !issues.length;
const receipt = {
  scope: selected.length ? 'single-case diagnostic' : 'W1 acceptance', passed,
  started: timestamp, ended: new Date().toISOString(), command: ['npm run review', ...selected].join(' -- '),
  head: gitObserved ? revision.stdout.trim() : null, worktree: gitObserved ? tree.stdout.trimEnd() : null,
  buildSha256: build, manifest: 'dist-manifest.json', files: files.length,
  lockSha256: sha256(await readFile('package-lock.json')), os: platform() + ' ' + release(), node: process.version,
  playwright: require('@playwright/test/package.json').version, browser,
  preview: { baseURL, route: '/work/', command: 'npm run preview -- --host 127.0.0.1 --port ' + port, lifecycle: 'test-owned' },
  counts: { expected: expected.length, discovered: cases.length, executed: cases.filter(c => c.results.some(status => status !== 'skipped')).length,
    skipped: cases.filter(c => c.results.includes('skipped')).length, passed: cases.filter(c => c.results.join() === 'passed').length },
  cases, runnerExit: result.status, report: 'playwright.json', evidenceSha256: hashes, issues,
};
await save('receipt.json', receipt);
console.log(relative(process.cwd(), join(dir, 'receipt.json')), JSON.stringify(receipt.counts), passed ? 'PASS' : 'FAIL', issues.join('; '));
if (!passed) process.exitCode = 1;
