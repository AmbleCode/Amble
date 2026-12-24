# Local host service

Optional local-host mode: an explicitly started Amble CLI daemon on the machine that
runs this extension host. `createLocalHostService` is the public entry.

This is a lifecycle over the installed CLI, not a second orchestration core. It
imports no server bootstrap code and starts no daemon of its own; the daemon is the
one `amble daemon start` owns, with the existing supervisor, configuration, local
credential and lock file.

## The CLI contract this composes

Read from the current CLI source and confirmed against the installed binary's own
help output. These are the facts a future edit must not get wrong.

| Fact                                                                                                                                                                                      | Why it matters                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Package `@amblecode/cli`; aliases `amble`, `amble-foundation`, `paseo`                                                                                                                     | Resolution tries the current name first, then the retained ones                                                         |
| Verbs are `daemon start`, `daemon status`, `daemon stop`                                                                                                                                  | Bare top-level `stop` interrupts an _agent_, never a daemon                                                             |
| `daemon start` accepts only `--home <path>` and `--timeout <seconds>`                                                                                                                     | No `--json`, no `--force`, no `--host`; `--host` on a local operation is `LOCAL_OPERATION`                              |
| JSON is requested on the parent: `daemon --json <verb>`                                                                                                                                   | `optsWithGlobals()` carries it down, including verbs that declare no `--json`. One shape works for all three            |
| `--home` is mutually exclusive with `--host`, and duplicated with a different value                                                                                                       | `TARGET_AMBIGUOUS`. This module emits exactly one, never twice                                                          |
| `--port`, `--listen`, `--relay`, `--no-relay`, `--relay-use-tls`, `--no-mcp`, `--no-inject-mcp`, `--web-ui`, `--no-web-ui`, `--hostnames`, `--allowed-hosts`, `--foreground` were removed | They fail with `REMOVED_LAUNCH_OPTION`. Nothing here can produce one, and `assertSupportedArgv` is the runtime backstop |
| Default home is `AMBLE_HOME ?? PASEO_HOME ?? ~/.amble`, resolved absolute                                                                                                                 | This module always passes an explicit `--home`, so the default never applies by accident                                |

`daemon status` reports `localDaemon` (`stopped` / `running` / `not_ready`) plus
`connectedDaemon` (`reachable` / `unreachable` / `auth_required` / `auth_failed` /
`not_probed`). `daemon start` reports `started` or `already_running`; `daemon stop`
reports `stopped` or `not_running`. `daemon stop` also raises `STOP_NOT_CONFIRMED`
and `daemon restart` raises `DAEMON_REPLACED` / `RESTART_NOT_CONFIRMED`, so a
timeout is never reported as a stop.

## Boundaries this service holds

- **Nothing on construction.** Activation, opening a folder and connecting must not
  start a daemon, a provider or a browser. The only entry points are `start`,
  `status` and `stop`.
- **Explicit home, every call.** There is no ambient default and no remembered
  selection. `assertLocalHome` rejects relative and traversing paths, so the
  parent can never act on a home the person did not choose.
- **Observe before start.** A matching daemon already running for that home is
  reused and reported as `alreadyRunning`; the start verb is not issued at all.
  That is what prevents a second daemon on one home.
- **One lifecycle per home.** A duplicate or racing `start` or `stop` is rejected
  with `AMBLE_LOCAL_HOST_BUSY`. It is not queued and not coalesced. The guard is
  released when the attempt settles, including on failure.
- **`dispose()` starts and stops nothing.** The daemon outlives the editor window
  and may be running someone's agents. Stopping is always an explicit request.
- **Trust gates mutation.** An untrusted workspace may read status; it may not
  start or stop a host.
- **Host capability gates everything.** A browser-only extension host has no
  process layer, so all three operations report
  `AMBLE_LOCAL_HOST_UNSUPPORTED_HOST` and the person connects to a running host.
- **The machine is named.** Every status carries `executionMachineId`, so a Remote
  SSH or Codespaces host never presents its daemon as the person's own computer.
- **Not the desktop's daemon.** `AMBLE_DESKTOP_MANAGED` and `PASEO_DESKTOP_MANAGED`
  are never set. A daemon started here is not the desktop app's daemon, and
  claiming otherwise would make the desktop host adopt and restart it on its own
  upgrade.

## Safety of the process boundary

- **Never a shell.** A person-selected home is argv, always. `shell: false`.
- **Bounded output.** Each stream stops accumulating at `MAX_OUTPUT_BYTES`. On
  overflow the child handle this module created is terminated and the request fails
  with `AMBLE_LOCAL_HOST_CLI_OUTPUT_EXCEEDED`; no buffer fragment is reported.
- **Only its own child is signalled.** There is no kill-by-pid path. A PID inside
  the CLI's payload is data, never a signal target.
- **Allowlisted child environment.** `buildChildEnv` copies a fixed list (PATH,
  home directory roots, temp, locale, TZ and platform roots) rather than
  subtracting from the parent's. A VS Code extension host inherits the developer's
  whole shell; forwarding provider secrets, proxy credentials, editor IPC handles
  or `NODE_OPTIONS` to a second process would spread them past their owner.
- **Sanitized errors.** Every message is fixed text chosen here. Raw stdout,
  stderr, stacks, CLI paths and PID numbers never reach a message, a log or a
  webview. The CLI's own bare diagnostic code is kept in `details.cliCode`, and
  `sanitizeCliCode` drops anything that is not a bare uppercase token.

## Windows execution

The installed Windows aliases are npm `.cmd` shims, and Node refuses to spawn a
`.cmd` with `shell: false` (`spawn` throws `EINVAL`). `planCliLaunch` therefore
resolves the real script entry and runs it argv-only under the extension host's own
Electron binary with `ELECTRON_RUN_AS_NODE=1`. Both global layouts are searched:
`<prefix>/<alias>.cmd` beside `<prefix>/node_modules/<package>/bin/amble`, and
`<prefix>/bin/<alias>.cmd` beside `<prefix>/lib/node_modules/<package>/bin/amble`.

When neither is recognised, or when the installed CLI is a desktop bundle wrapper
rather than an npm install, `planCliLaunch` returns `null` and the service reports
`AMBLE_LOCAL_HOST_CLI_MISSING` with the install hint. **It does not fall back to a
shell.** Supply `executablePath`, or the whole `runCli` port, for those installs.

## Composition

```ts
const localHost = createLocalHostService({
  environment: {
    executionMachineId: vscode.env.remoteName ?? "local",
    canRunDaemon: vscode.env.uiKind !== vscode.UIKind.Web,
  },
  isWorkspaceTrusted: () => vscode.workspace.isTrusted,
  // executablePath / resolveExecutable / runCli / runtime / baseEnv are optional.
});
```

The parent owns commands, the manifest, the home picker and the stop review guard.
This service supplies `status`, `start` and `stop` and nothing else.

## Tests

```
node app/packages/vscode/node_modules/vitest/vitest.mjs run --root app/packages/vscode \
  src/local-host/tests/cli.test.ts src/local-host/tests/service.test.ts \
  src/local-host/tests/runner.test.ts --maxWorkers 1
```

Injectable fakes only; no running host, provider or real daemon is contacted. The
process-port bounds tests spawn `process.execPath` directly to exercise the output
cap. Package typecheck is `tsc --noEmit -p app/packages/vscode/tsconfig.json`.

## Not delivered

- Commands, status bar, quick pick, home picker and the stop review guard: parent.
- Any Studio tab, files/Git, terminal, preview, sharing, publishing or remote
  desktop surface: out of this module's scope.
- Installed-extension acceptance on Windows, macOS or a remote host: parent.
  No daemon was started or stopped while building this module.
