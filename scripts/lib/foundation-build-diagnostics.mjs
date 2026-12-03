import { spawn, spawnSync } from 'node:child_process';
import { closeSync, fsyncSync, openSync, renameSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';

const outputLimit = 64 * 1024 ** 2;
const now = () => new Date().toISOString();

// Public OS metadata for this positively owned child only. A fast exit or an
// unavailable query leaves birth UNKNOWN; a spawn observation is not an OS birth.
function observeWindowsBirth(pid, requestedAt, spawnedAt) {
  if (process.platform !== 'win32') return null;
  const result = spawnSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `$p=Get-Process -Id ${pid} -ErrorAction Stop; $p.StartTime.ToUniversalTime().ToString('o')`,
    ],
    { encoding: 'utf8', windowsHide: true, timeout: 5000, maxBuffer: 4096 },
  );
  if (result.error || result.status !== 0) return null;
  const value = result.stdout.trim();
  const time = Date.parse(value);
  return time >= Date.parse(requestedAt) && time <= Date.parse(spawnedAt) ? value : null;
}

function snapshot(path, value) {
  const temporary = path + '.next';
  const fd = openSync(temporary, 'wx');
  try {
    writeFileSync(fd, JSON.stringify(value, null, 2) + '\n');
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(temporary, path);
}

// Only the Windows entry selects this runner. Linux and existing synchronous
// injected runners retain their interface. Raw diagnostics stay private, outside
// the candidate payload; stdout gets no raw log, environment or error message.
export function runRecordedBuild(command, args, options, { signal, limit = outputLimit } = {}) {
  const { evidence, source, requiredSmoke } = options.diagnostics;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > outputLimit)
    throw new Error('Invalid diagnostic output bound.');
  const statePath = join(evidence, 'build-state.json');
  const log = openSync(join(evidence, 'build.log'), 'wx');
  const state = {
    schemaVersion: 1,
    source,
    command,
    args,
    cwd: options.cwd,
    requestedAt: now(),
    phase: 'build-command-requested',
    phaseBasis: 'producer control flow',
    lastObservedOutputPhase: null,
    pid: null,
    spawnedAt: null,
    osBornAt: null,
    exitObservedAt: null,
    closeObservedAt: null,
    exitCode: null,
    signal: null,
    cancellationRequestedAt: null,
    closure: 'UNKNOWN until owned child close event',
    descendantClosure: 'not established by a root-child receipt',
    observedBytes: 0,
    persistedBytes: 0,
    outputLimit: limit,
    outputTruncated: false,
    errorCode: null,
    acceptance: 'not evaluated',
  };
  let diagnosticError = null;
  let child;
  let timer;
  let dirty = false;
  const markers = new Set();
  const decoder = new StringDecoder('utf8');
  let recent = '';
  let line = '';
  const save = () => {
    try {
      if (dirty) fsyncSync(log);
      dirty = false;
      snapshot(statePath, { ...state, recordedAt: now() });
    } catch {
      diagnosticError = 'DIAGNOSTIC_WRITE_FAILED';
      // Never throw through a data callback or abandon the spawned child.
    }
  };
  const recordPhase = (phase, phaseBasis = 'producer control flow') => {
    state.phase = phase;
    state.phaseBasis = phaseBasis;
    if (phaseBasis.startsWith('observed stdout')) state.lastObservedOutputPhase = phase;
    save();
  };
  const observeStdout = (text) => {
    const combined = recent + text;
    for (const marker of requiredSmoke) if (combined.includes(marker)) markers.add(marker);
    recent = combined.slice(-Math.max(4096, ...requiredSmoke.map((marker) => marker.length)));
    const parts = text.split('\n');
    for (let index = 0; index < parts.length; index++) {
      line = (line + parts[index]).slice(-4096);
      if (index === parts.length - 1) continue;
      // npm's script banner is an observed label, never proof of completion or
      // the actual current subprocess. Arbitrary output is not a phase name.
      const banner = /^> [@\w./-]+@[\w.+-]+ (build(?::[\w-]+)*)\s*$/.exec(line.trim());
      if (banner) recordPhase(banner[1], 'observed stdout npm script banner; not completion');
      line = '';
    }
  };
  const consume = (bytes, stdout) => {
    state.observedBytes += bytes.length;
    const retained = bytes.subarray(0, Math.max(0, limit - state.persistedBytes));
    try {
      if (retained.length) {
        let written = 0;
        while (written < retained.length) {
          const count = writeSync(log, retained, written, retained.length - written);
          if (!count) throw new Error('Diagnostic write made no progress.');
          written += count;
          state.persistedBytes += count;
          dirty = true;
        }
      }
    } catch {
      diagnosticError = 'DIAGNOSTIC_WRITE_FAILED';
    }
    if (state.observedBytes > limit) {
      state.outputTruncated = true;
      state.errorCode = 'OUTPUT_LIMIT_EXCEEDED';
      // Keep draining and wait for closure. Never kill an npm process tree by
      // name or mistake closure of cmd.exe for proof of descendant closure.
    }
    if (stdout) observeStdout(decoder.write(bytes));
  };
  save();
  if (diagnosticError) {
    closeSync(log);
    throw new Error('Cannot persist the pre-launch diagnostic receipt.');
  }
  return new Promise((resolve, reject) => {
    const requestCancellation = () => {
      state.cancellationRequestedAt ??= now();
      save();
      // Production parent signals record a request and retain the wait. A hard
      // runner kill cannot execute cleanup. Only an explicit synthetic signal
      // terminates its own direct child; no provider or foreign process lookup.
    };
    const cancelSyntheticChild = () => {
      requestCancellation();
      if (child?.pid && state.closeObservedAt === null) child.kill();
    };
    const cleanup = () => {
      clearInterval(timer);
      process.off('SIGINT', requestCancellation);
      process.off('SIGTERM', requestCancellation);
      signal?.removeEventListener('abort', cancelSyntheticChild);
    };
    try {
      child = spawn(command, args, {
        cwd: options.cwd,
        env: options.env,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch {
      state.errorCode = 'SPAWN_FAILED';
      state.closure = 'no child created';
      save();
      closeSync(log);
      reject(new Error('Build child could not be created.'));
      return;
    }
    // Attach all child listeners before any receipt or metadata query can fail.
    child.on('error', (error) => {
      state.errorCode = error.code ?? 'CHILD_ERROR';
      save();
    });
    child.stdout.on('data', (bytes) => consume(bytes, true));
    child.stderr.on('data', (bytes) => consume(bytes, false));
    child.stdout.on('error', () => {
      diagnosticError = 'STDOUT_READ_FAILED';
    });
    child.stderr.on('error', () => {
      diagnosticError = 'STDERR_READ_FAILED';
    });
    child.on('exit', (code, exitSignal) => {
      state.exitObservedAt = now();
      state.exitCode = code;
      state.signal = exitSignal;
      save();
    });
    child.on('close', (code, exitSignal) => {
      cleanup();
      observeStdout(decoder.end());
      state.closeObservedAt = now();
      state.exitCode = code;
      state.signal = exitSignal;
      state.closure = state.pid ? 'owned root child and stdio closed' : 'spawn failed; no child';
      state.errorCode ??= diagnosticError;
      recordPhase('build-command-closed');
      try {
        fsyncSync(log);
      } catch {
        diagnosticError = 'DIAGNOSTIC_WRITE_FAILED';
      } finally {
        try {
          closeSync(log);
        } catch {
          diagnosticError = 'DIAGNOSTIC_CLOSE_FAILED';
        }
      }
      resolve({
        status: code,
        signal: exitSignal,
        error:
          state.errorCode || diagnosticError || state.cancellationRequestedAt
            ? { code: state.errorCode ?? diagnosticError ?? 'CANCELLATION_REQUESTED' }
            : undefined,
        stdout: [...markers].join('\n'),
        stderr: '',
        diagnosticsPersisted: true,
        receipt: { ...state, diagnosticError },
        recordPhase: (phase) =>
          snapshot(statePath, {
            ...state,
            phase,
            phaseBasis: 'producer control flow',
            recordedAt: now(),
          }),
      });
    });
    child.on('spawn', () => {
      state.pid = child.pid;
      state.spawnedAt = now();
      recordPhase('build-command-running');
      try {
        state.osBornAt = observeWindowsBirth(child.pid, state.requestedAt, state.spawnedAt);
      } catch {
        state.osBornAt = null;
      }
      save();
      if (signal?.aborted) cancelSyntheticChild();
    });
    process.on('SIGINT', requestCancellation);
    process.on('SIGTERM', requestCancellation);
    signal?.addEventListener('abort', cancelSyntheticChild, { once: true });
    timer = setInterval(save, 1000);
  });
}
