// The supervisor runs as its own process, before and beside the daemon, so it
// must not pull the daemon's entry graph in with it. This is the whole surface
// scripts/supervisor-entrypoint.ts, scripts/supervisor.ts and
// scripts/supervisor-log-config.ts need.
//
// It also exists so the compiled scripts do not drag src/** into their own
// program. tsconfig.scripts.json uses rootDir "." to keep dist/scripts, which
// made TypeScript re-emit every module the scripts imported under dist/src and
// rewrite their specifiers to ../src/**. The packaged daemon therefore needed a
// second copy of the pid-lock and supervisor modules that electron-builder
// excluded as a "leftover of the pre-re-layout output tree", and the packaged
// supervisor entry failed to resolve. Importing the package's own subpath keeps
// every dependency on the canonical dist/server output.
export { PRIVATE_FILE_MODE } from "./private-files.js";
export { loadPersistedConfig } from "./persisted-config.js";
export { daemonLogPath } from "./daemon-instance.js";
export { resolveAmbleHome } from "./amble-home-compat.js";
export {
  acquirePidLock,
  PidLockError,
  releasePidLock,
  startPidLockHeartbeat,
  updatePidLock,
} from "./pid-lock.js";
export { applySherpaLoaderEnv } from "./speech/providers/local/sherpa/sherpa-runtime-env.js";
export { readAmbleEnv } from "../utils/amble-env.js";
export { signalProcessTree } from "../utils/tree-kill.js";
