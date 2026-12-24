/** Runs only through the existing, project-authorized terminal owner. No shell text from the project is interpolated. */
export const TEST_EVIDENCE_SCRIPT = String.raw`
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const [runId, reporter, mode, selectedFile, selectedContentHash] = process.argv.slice(1);
if (!/^[a-f0-9]{32}$/.test(runId)) process.exit(2);
if (!['npm-exit','vitest-json','playwright-json'].includes(reporter)) process.exit(2);
if (selectedFile !== undefined && (reporter !== 'playwright-json' || !/^[A-Za-z0-9_/-]+(?:\.[A-Za-z0-9_-]+)*\.spec\.[cm]?[jt]s$/.test(selectedFile) || selectedFile.length > 240 || selectedFile.split('/').some(p => !p || p === '.' || p === '..' || p.startsWith('.') || ['node_modules','dist','build','coverage'].includes(p.toLowerCase())))) process.exit(2);
if (selectedFile && !/^[a-f0-9]{64}$/.test(selectedContentHash || '')) process.exit(2);
const root = fs.realpathSync(process.cwd());
const relative = '.amble/review-evidence/' + runId + '.json';
const evidencePath = path.join(root, relative);
function inside(p) { const r = path.relative(root, p); return r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r); }
let fd = null;
try {
  for (const name of ['.amble', '.amble/review-evidence']) {
    const directory = path.join(root, name);
    if (!fs.existsSync(directory)) fs.mkdirSync(directory);
    if (fs.lstatSync(directory).isSymbolicLink() || !inside(fs.realpathSync(directory))) throw new Error('PROJECT_TESTS_EVIDENCE_PATH_INVALID');
  }
  if (fs.readdirSync(path.dirname(evidencePath)).length >= 32) throw new Error('PROJECT_TESTS_EVIDENCE_LIMIT');
  fd = fs.openSync(evidencePath, 'wx', 0o600);
} catch { console.error('PROJECT_TESTS_EVIDENCE_UNAVAILABLE: review evidence cannot be saved; npm tests remain available.'); }
function identity() {
  try {
    const revision = cp.execFileSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8', timeout:5000}).trim();
    if (!/^[a-f0-9]{40,64}$/.test(revision)) return null;
    const listing = cp.execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {timeout:5000, maxBuffer:1024*1024}).toString('utf8');
    const names = [...new Set(listing.split('\0').filter(name => name && !name.startsWith('.amble/review-evidence/') && !name.startsWith('.amble/review-evidence/')))].sort();
    // A selected ignored/unlisted spec is runnable but cannot inherit a tracked-content freshness claim.
    if (selectedFile && !names.includes(selectedFile)) return null;
    if (names.length > 2000) return null;
    const hash = crypto.createHash('sha256'); let total = 0;
    hash.update(revision);
    for (const name of names) {
      const filename = path.resolve(root, name);
      if (!inside(filename)) return null;
      hash.update('\0' + name + '\0');
      if (!fs.existsSync(filename)) { hash.update('deleted'); continue; }
      const stat = fs.lstatSync(filename);
      if (!stat.isFile() || stat.isSymbolicLink() || !inside(fs.realpathSync(filename)) || stat.size > 4*1024*1024) return null;
      total += stat.size; if (total > 32*1024*1024) return null;
      const inputFd = fs.openSync(filename, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
      try {
        const opened = fs.fstatSync(inputFd);
        if (!opened.isFile() || opened.size !== stat.size || opened.ino !== stat.ino || !inside(fs.realpathSync(filename))) return null;
        const bytes = Buffer.alloc(stat.size + 1);
        const read = fs.readSync(inputFd, bytes, 0, bytes.length, 0);
        const finalStat = fs.fstatSync(inputFd);
        if (read !== stat.size || finalStat.size !== stat.size || finalStat.mtimeMs !== opened.mtimeMs) return null;
        hash.update(String(stat.mode & 511) + '\0'); hash.update(bytes.subarray(0, read));
      } finally { fs.closeSync(inputFd); }
    }
    return {revision, content:hash.digest('hex')};
  } catch { return null; }
}
const record = {version:1, runId, reporter, startedAt:new Date().toISOString(), finishedAt:null, status:'running', exitCode:null, counts:null, failures:[], before:fd === null ? null : identity(), after:null};
if (selectedFile) record.selection = selectedFile;
function save() {
  if (fd === null) return;
  try { const bytes = Buffer.from(JSON.stringify(record)); fs.ftruncateSync(fd, 0); fs.writeSync(fd, bytes, 0, bytes.length, 0); fs.fsyncSync(fd); }
  catch { try { fs.closeSync(fd); } catch {} fd = null; }
}
save();
if (mode === 'identity') {
  if (fd === null) process.exit(2);
  record.after = identity(); record.status = 'unknown'; record.finishedAt = new Date().toISOString(); save();
  if (fd === null) process.exit(2);
  fs.closeSync(fd); process.exit(0);
}
const args = ['--silent', 'test'];
if (reporter === 'vitest-json') args.push('--', '--reporter=json');
if (reporter === 'playwright-json') args.push('--', '--reporter=json');
let output = ''; let truncated = false;
let command = process.platform === 'win32' ? 'npm.cmd' : 'npm';
let childArgs = args;
let shell = process.platform === 'win32';
if (selectedFile) {
  try {
    if (JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).scripts?.test?.trim() !== 'playwright test') throw new Error('unsupported');
    const cli = fs.realpathSync(require.resolve('@playwright/test/cli', {paths:[root]}));
    if (!inside(cli)) throw new Error('outside');
    const file = path.resolve(root, selectedFile);
    if (!inside(file) || fs.lstatSync(file).isSymbolicLink() || !inside(fs.realpathSync(file)) || !fs.statSync(file).isFile()) throw new Error('invalid');
    if (crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== selectedContentHash) throw new Error('changed');
    const filter = '^' + file.replace(/[.*+?^$()|[\]\\]/g, '\\$&') + '$';
    command = process.execPath; childArgs = [cli, 'test', filter, '--no-deps', '--reporter=json']; shell = false;
  } catch { record.status='unknown'; record.finishedAt=new Date().toISOString(); save(); if (fd !== null) fs.closeSync(fd); console.error('PROJECT_TESTS_SELECTION_UNSUPPORTED: selected check was not run.'); process.exit(2); }
}
const child = cp.spawn(command, childArgs, {cwd:root, shell, stdio:['inherit','pipe','inherit']});
child.stdout.on('data', data => { process.stdout.write(data); if (Buffer.byteLength(output) + data.length <= 1024*1024) output += data.toString('utf8'); else truncated = true; });
child.on('error', () => finish(null));
let done = false;
function finish(code, signal) {
  if (done) return; done = true;
  record.exitCode = Number.isInteger(code) ? code : null;
  record.status = signal ? 'cancelled' : code === 0 ? 'passed' : Number.isInteger(code) ? 'failed' : 'unknown';
  record.after = fd === null ? null : identity(); record.finishedAt = new Date().toISOString();
  if (reporter === 'vitest-json' && !truncated) {
    try {
      const report = JSON.parse(output);
      const counts = {passed:report.numPassedTests, failed:report.numFailedTests, skipped:report.numPendingTests, total:report.numTotalTests};
      if (Object.values(counts).every(n => Number.isSafeInteger(n) && n >= 0) && counts.passed + counts.failed + counts.skipped === counts.total && typeof report.success === 'boolean') {
        record.counts = counts;
        if ((report.success === false || counts.failed > 0) && !signal) record.status = 'failed';
        let index = 0;
        for (const suite of Array.isArray(report.testResults) ? report.testResults : []) {
          for (const assertion of Array.isArray(suite.assertionResults) ? suite.assertionResults : []) {
            if (assertion.status !== 'failed' || record.failures.length >= 20) continue;
            index++;
            let file = typeof suite.name === 'string' ? path.relative(root, suite.name).replace(/\\/g,'/') : null;
            if (!file || file.startsWith('../../') || path.isAbsolute(file) || /[\r\n]/.test(file) || file.length > 300) file = null;
            record.failures.push({id:'assertion-' + index, label:'Failed assertion ' + index, file});
          }
        }
      }
    } catch {}
  }
  if (reporter === 'playwright-json' && !truncated) {
    try {
      const report = JSON.parse(output), stats = report.stats;
      const values = [stats.expected,stats.unexpected,stats.skipped,stats.flaky];
      if (!values.every(n => Number.isSafeInteger(n) && n >= 0)) throw new Error('invalid');
      if (stats.flaky > 0) { if (!signal) record.status='unknown'; }
      else {
        record.counts = {passed:stats.expected,failed:stats.unexpected,skipped:stats.skipped,total:stats.expected+stats.unexpected+stats.skipped};
        if (!signal && (stats.unexpected > 0 || (Array.isArray(report.errors) && report.errors.length))) record.status='failed';
        if (!signal && record.status === 'passed' && (record.counts.total === 0 || stats.expected === 0)) record.status='unknown';
      }
    } catch {}
  }
  if (reporter === 'vitest-json' && record.counts === null && record.status === 'passed') record.status = 'unknown';
  if (reporter === 'playwright-json' && record.counts === null && record.status === 'passed') record.status = 'unknown';
  if (record.status === 'failed' && record.failures.length === 0) record.failures.push({id:'process', label:'Test command failed', file:null});
  save();
  if (fd !== null) { fs.closeSync(fd); console.log('\nAmble test evidence saved. Full output remains in this terminal.'); }
  else console.log('\nPROJECT_TESTS_EVIDENCE_UNAVAILABLE: npm tests finished without saved review evidence.');
  process.exitCode = Number.isInteger(code) ? code : 1;
}
child.on('close', finish);
`;
