import { existsSync, lstatSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { verifyPreparedCliWebUi } from './package-foundation-cli.mjs';
import { isolatedEnvironment, readArguments } from './lib/foundation-cli-distribution.mjs';

function contains(directory, file) {
  const name = relative(directory, file);
  return name === '' || (!name.split(/[\\/]/).includes('..') && !isAbsolute(name));
}

function realOutput(output) {
  const pending = [];
  let ancestor = output;
  while (!existsSync(ancestor)) {
    pending.unshift(relative(dirname(ancestor), ancestor));
    ancestor = dirname(ancestor);
  }
  return join(realpathSync(ancestor), ...pending);
}

function needsWebUiBuild(error, foundation) {
  if (
    /^WEB_UI_(?:BUILD_REQUIRED|BUILD_STALE|BUILD_BYTES_CHANGED|PRIVATE_INPUT_BINDING_INVALID|OBSERVED_INPUT_CHANGED)(?::|$)/.test(
      error.message,
    )
  )
    return true;
  return (
    error.code === 'ENOENT' &&
    typeof error.path === 'string' &&
    (resolve(error.path) === join(foundation, 'packages/expo-two-way-audio/build') ||
      contains(join(dirname(foundation), 'output/daemon-web-ui'), resolve(error.path)))
  );
}

// This explicit preparation command may write the selected build tree. The archive
// producer remains read-only and always repeats the same strict verification.
export async function runCliWebUiBuild(foundation, output, options = {}) {
  const started = Date.now();
  const command = process.execPath;
  const args = [join(foundation, 'scripts/build-daemon-web-ui.mjs')];
  const record = {
    command,
    args,
    startedAt: new Date(started).toISOString(),
    cleanupConfirmed: false,
  };
  const controller = new AbortController();
  const abort = () => controller.abort();
  process.once('SIGINT', abort);
  process.once('SIGTERM', abort);
  try {
    let run = options.runNativeCommand;
    if (!run) {
      const require = createRequire(join(foundation, 'package.json'));
      const owner = await import(
        pathToFileURL(require.resolve('@getpaseo/server/native-app-preview')).href
      );
      run = owner.runNativeCommand;
    }
    const result = await run(command, args, {
      cwd: foundation,
      env: isolatedEnvironment(),
      signal: controller.signal,
      timeoutMs: options.timeoutMs ?? 1800000,
      maxOutputBytes: 4 * 1024 * 1024,
    });
    Object.assign(record, result, { cleanupConfirmed: true, outputAvailable: true });
    return result;
  } catch (error) {
    record.error = error.code ?? error.message;
    record.cleanupConfirmed = [
      'NATIVE_COMMAND_INVALID',
      'NATIVE_COMMAND_CANCELLED',
      'NATIVE_COMMAND_TIMEOUT',
      'NATIVE_COMMAND_OUTPUT_LIMIT',
      'NATIVE_COMMAND_FAILED',
    ].includes(error.code);
    record.outputAvailable = false;
    record.outputLimitation =
      'The existing owned runner exposes typed errors without captured output on failure.';
    throw error;
  } finally {
    process.off('SIGINT', abort);
    process.off('SIGTERM', abort);
    record.durationSeconds = (Date.now() - started) / 1000;
    writeFileSync(join(output, 'build.json'), JSON.stringify(record, null, 2) + '\n', {
      flag: 'wx',
    });
  }
}

export async function prepareCliWebUi(options, runtime = {}) {
  if (!options.foundation || !options.output)
    throw new Error('--foundation and --output are required');
  const foundation = resolve(options.foundation);
  const output = resolve(options.output);
  const stat = lstatSync(foundation);
  if (!stat.isDirectory() || stat.isSymbolicLink())
    throw new Error('Foundation must be an ordinary writable preparation directory');
  if (contains(realpathSync(foundation), realOutput(output)))
    throw new Error('Output must be outside the prepared foundation');
  if (existsSync(output))
    throw new Error('Output already exists; preserve it and select a fresh directory');
  mkdirSync(dirname(output), { recursive: true });
  mkdirSync(output);
  const started = Date.now();
  const result = { schemaVersion: 1, foundation, passed: false, reused: false };
  try {
    let webUi;
    try {
      webUi = verifyPreparedCliWebUi(foundation);
      result.reused = true;
    } catch (error) {
      if (!needsWebUiBuild(error, foundation)) throw error;
      result.buildReason = error.message;
      const build = await runCliWebUiBuild(foundation, output, runtime);
      if (build.exitCode !== 0)
        throw new Error('Daemon web UI build failed; see retained build receipt');
      webUi = verifyPreparedCliWebUi(foundation);
    }
    result.webUi = {
      sourceDigest: webUi.sourceDigest,
      compiledDigest: webUi.compiledDigest,
      inputBindingSha256: webUi.inputBindingSha256,
    };
    result.passed = true;
    return result;
  } catch (error) {
    result.error = error.message;
    throw error;
  } finally {
    result.durationSeconds = (Date.now() - started) / 1000;
    writeFileSync(join(output, 'preparation.json'), JSON.stringify(result, null, 2) + '\n', {
      flag: 'wx',
    });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const result = await prepareCliWebUi(
      readArguments(process.argv.slice(2), ['foundation', 'output']),
    );
    console.log(JSON.stringify({ passed: result.passed, reused: result.reused }));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
