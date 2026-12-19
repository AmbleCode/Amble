import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { prepareCliWebUi, runCliWebUiBuild } from './prepare-foundation-cli-web-ui.mjs';
import { verifyPreparedCliWebUi } from './package-foundation-cli.mjs';

// CI builds the normal foundation server graph before root tests. A local source
// check can explicitly select an input-qualified read-only graph instead.
const runtimeFoundation =
  process.env.AMBLE_NPM_TEST_FOUNDATION ??
  process.env.LYRE_NPM_TEST_FOUNDATION ??
  fileURLToPath(new URL('../app', import.meta.url));
const runtime = await import(
  pathToFileURL(
    createRequire(join(runtimeFoundation, 'package.json')).resolve(
      '@getpaseo/server/native-app-preview',
    ),
  ).href
);
const prepareFixture = (options) =>
  prepareCliWebUi(options, { runNativeCommand: runtime.runNativeCommand });

// Tiny real source/compiled/Metro fixtures exercise the production guard. The
// fixture builder is a child process, not an Expo build or release acceptance.
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'amble-npm-web-ui-prepare-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const foundation = join(root, 'app');
  const put = (name, bytes) => {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
  };
  put('.gitignore', '/app/packages/*/dist/\n/app/packages/expo-two-way-audio/build/\n');
  put('app/MODIFICATIONS.md', 'fixture notices');
  put(
    'app/scripts/daemon-web-ui-assets.mjs',
    readFileSync(new URL('../app/scripts/daemon-web-ui-assets.mjs', import.meta.url)),
  );
  put(
    'app/scripts/build-daemon-web-ui.mjs',
    `
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { gzipSync, brotliCompressSync } from 'node:zlib';
import { recordWebUiBuild, recordWebUiMetroInputs, webUiSourceDigest, webUiCompiledDigest } from './daemon-web-ui-assets.mjs';
const foundation = process.cwd();
const root = dirname(foundation);
appendFileSync(join(root, 'build-count.txt'), 'build\\n');
const mode = existsSync(join(root, 'build-mode.txt')) ? readFileSync(join(root, 'build-mode.txt'), 'utf8') : 'normal';
if (mode === 'fail') throw new Error('fixture build failure');
if (mode === 'timeout') {
  const heartbeat = join(root, 'grandchild-heartbeat.json');
  spawn(process.execPath, ['-e', "const fs=require('node:fs');const file=process.argv[1];const beat=()=>fs.writeFileSync(file,JSON.stringify({pid:process.pid,tick:Date.now()}));beat();setInterval(beat,20);", heartbeat], { stdio: ['ignore', 'inherit', 'inherit'] });
  await new Promise(() => {});
}
if (mode !== 'noop') {
  const audio = join(foundation, 'packages/expo-two-way-audio/build');
  mkdirSync(audio, { recursive: true });
  writeFileSync(join(audio, 'index.js'), 'export const fixture = 1;');
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  const requestId = randomUUID();
  const observation = join(root, 'observations', requestId);
  mkdirSync(observation, { recursive: true });
  const observed = join(foundation, 'scripts/build-daemon-web-ui.mjs');
  const request = { id: requestId, directory: observation, toolFiles: [{ realPath: observed, sha256: digest(readFileSync(observed)) }], reviewFiles: [], requiredFiles: [] };
  const requestFile = join(observation, 'request.json');
  writeFileSync(requestFile, JSON.stringify(request));
  const requestSha256 = digest(readFileSync(requestFile));
  writeFileSync(join(observation, 'observation-fixture.json'), JSON.stringify({ requestId: request.id, requestSha256, status: 'complete', platform: 'web', environment: 'client', modules: [], assetInputs: [], artifacts: [{ type: 'js', filename: 'entry.js', sha256: 'a'.repeat(64) }] }));
  const inputBindingSha256 = recordWebUiMetroInputs(foundation, { request, requestFile, requestSha256 });
  const server = join(foundation, 'packages/server/dist/server');
  const output = join(server, 'web-ui');
  mkdirSync(output, { recursive: true });
  const files = [['index.html', '<script src="/entry.js"></script>'], ['entry.js', 'console.log("fixture");']].map(([path, value]) => {
    const bytes = Buffer.from(value);
    writeFileSync(join(output, path), bytes);
    writeFileSync(join(output, path + '.gz'), gzipSync(bytes));
    writeFileSync(join(output, path + '.br'), brotliCompressSync(bytes));
    return { path, sha256: digest(bytes) };
  });
  recordWebUiBuild(server, webUiSourceDigest(foundation), webUiCompiledDigest(foundation), inputBindingSha256, files);
}
`,
  );
  for (const name of ['protocol', 'relay', 'highlight', 'client', 'plugin', 'expo-two-way-audio'])
    put(
      `app/packages/${name}/${name === 'expo-two-way-audio' ? 'build' : 'dist'}/index.js`,
      'export const fixture = 1;',
    );
  execFileSync('git', ['init', '--quiet'], { cwd: root });
  execFileSync('git', ['add', 'app'], { cwd: root });
  return {
    root,
    foundation,
    output: join(root, 'evidence01'),
    count: () =>
      existsSync(join(root, 'build-count.txt'))
        ? readFileSync(join(root, 'build-count.txt'), 'utf8').trim().split('\n').length
        : 0,
    receipt: (output) => JSON.parse(readFileSync(join(output, 'preparation.json'))),
  };
}

test('missing web UI runs its owned builder then passes the actual source/compiled/Metro guard', async (t) => {
  const f = fixture(t);
  const result = await prepareFixture(f);
  assert.equal(result.passed, true);
  assert.equal(result.reused, false);
  assert.match(result.buildReason, /WEB_UI_BUILD_REQUIRED/);
  assert.equal(f.count(), 1);
  assert.equal(
    verifyPreparedCliWebUi(f.foundation).inputBindingSha256,
    result.webUi.inputBindingSha256,
  );
  assert.equal(JSON.parse(readFileSync(join(f.output, 'build.json'))).exitCode, 0);
});

test('qualified web UI is reused without invoking or rewriting its builder output', async (t) => {
  const f = fixture(t);
  await prepareFixture(f);
  const receiptFile = join(f.foundation, 'packages/server/dist/server/web-ui-build.json');
  const before = readFileSync(receiptFile);
  const output = join(f.root, 'evidence02');
  const result = await prepareFixture({ foundation: f.foundation, output });
  assert.equal(result.reused, true);
  assert.equal(f.count(), 1);
  assert.deepEqual(readFileSync(receiptFile), before);
  assert.equal(existsSync(join(output, 'build.json')), false);
});

test('a fresh server graph without compiled audio runs the owning browser dependency build', async (t) => {
  const f = fixture(t);
  rmSync(join(f.foundation, 'packages/expo-two-way-audio/build'), { recursive: true });
  const result = await prepareFixture(f);
  assert.equal(result.passed, true);
  assert.equal(result.reused, false);
  assert.equal(f.count(), 1);
  assert.match(result.buildReason, /ENOENT/);
  assert.doesNotThrow(() => verifyPreparedCliWebUi(f.foundation));
});

test('missing private Metro binding is rebuilt and strictly verified', async (t) => {
  const f = fixture(t);
  await prepareFixture(f);
  rmSync(join(f.root, 'output/daemon-web-ui/latest.json'));
  const result = await prepareFixture({
    foundation: f.foundation,
    output: join(f.root, 'evidence02'),
  });
  assert.equal(result.reused, false);
  assert.equal(f.count(), 2);
  assert.doesNotThrow(() => verifyPreparedCliWebUi(f.foundation));
});

test('unexpected missing source fails without starting a build and retains its failure', async (t) => {
  const f = fixture(t);
  rmSync(join(f.foundation, 'MODIFICATIONS.md'));
  await assert.rejects(prepareFixture(f), { code: 'ENOENT' });
  assert.equal(f.count(), 0);
  assert.equal(f.receipt(f.output).passed, false);
  assert.equal(existsSync(join(f.output, 'build.json')), false);
});

test('failed owned build retains its original qualification failure and child receipt', async (t) => {
  const f = fixture(t);
  writeFileSync(join(f.root, 'build-mode.txt'), 'fail');
  await assert.rejects(prepareFixture(f), /Daemon web UI build failed/);
  const receipt = f.receipt(f.output);
  assert.equal(receipt.passed, false);
  assert.match(receipt.buildReason, /WEB_UI_BUILD_REQUIRED/);
  assert.equal(JSON.parse(readFileSync(join(f.output, 'build.json'))).exitCode, 1);
});

test('a successful child cannot qualify stale bytes without passing the post-build guard', async (t) => {
  const f = fixture(t);
  await prepareFixture(f);
  writeFileSync(join(f.foundation, 'MODIFICATIONS.md'), 'changed source');
  writeFileSync(join(f.root, 'build-mode.txt'), 'noop');
  const output = join(f.root, 'evidence02');
  await assert.rejects(prepareFixture({ foundation: f.foundation, output }), /WEB_UI_BUILD_STALE/);
  assert.equal(f.receipt(output).passed, false);
  assert.match(f.receipt(output).buildReason, /WEB_UI_BUILD_STALE/);
  assert.equal(JSON.parse(readFileSync(join(output, 'build.json'))).exitCode, 0);
});

test('preparation preserves existing evidence and rejects source or junction output aliases', async (t) => {
  const f = fixture(t);
  mkdirSync(f.output);
  writeFileSync(join(f.output, 'retained.txt'), 'keep');
  await assert.rejects(prepareFixture(f), /Output already exists/);
  assert.equal(readFileSync(join(f.output, 'retained.txt'), 'utf8'), 'keep');
  for (const output of [join(f.foundation, 'evidence'), join(f.foundation, '..evidence')])
    await assert.rejects(prepareFixture({ foundation: f.foundation, output }), /outside/);
  const alias = join(f.root, 'foundation-alias');
  symlinkSync(f.foundation, alias, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(
    prepareFixture({ foundation: f.foundation, output: join(alias, 'evidence') }),
    /outside/,
  );
  await assert.rejects(
    prepareFixture({ foundation: alias, output: join(f.root, 'evidence02') }),
    /ordinary/,
  );
  assert.equal(f.count(), 0);
});

test('the owned build runner times out a real child and grandchild before reporting cleanup', async (t) => {
  const f = fixture(t);
  mkdirSync(f.output);
  writeFileSync(join(f.root, 'build-mode.txt'), 'timeout');
  await assert.rejects(
    runCliWebUiBuild(f.foundation, f.output, {
      runNativeCommand: runtime.runNativeCommand,
      timeoutMs: 2000,
    }),
    { code: 'NATIVE_COMMAND_TIMEOUT' },
  );
  const receipt = JSON.parse(readFileSync(join(f.output, 'build.json')));
  assert.equal(receipt.cleanupConfirmed, true);
  assert.equal(receipt.outputAvailable, false);
  const heartbeatFile = join(f.root, 'grandchild-heartbeat.json');
  const stopped = readFileSync(heartbeatFile);
  await new Promise((done) => setTimeout(done, 100));
  assert.deepEqual(
    readFileSync(heartbeatFile),
    stopped,
    'The descendant must stop writing before the runner settles.',
  );
  if (process.platform === 'win32')
    assert.throws(() => process.kill(JSON.parse(stopped).pid, 0), { code: 'ESRCH' });
});
