# Workspace development environments (Experimental)

This feature runs explicitly reviewed repository recipes for a single existing workspace.
It implements create, optional suspend/resume, destroy, explicit provider reconciliation,
cancellation and connection handoff. Compute and billing remain with the person's provider.
Adding or selecting a recipe, opening the panel, starting Amble and reconnecting never run one.

## Entry points and state

`index.ts` exports the host composition factory, service, filesystem adapter, owned process
runner and session boundary. Construct one `createWorkspaceEnvironmentHost` per daemon,
initialize it before advertising support, and create a boundary per connected Session.
The app exports `WorkspaceEnvironmentsModel` and `WorkspaceEnvironmentsPanel` from its
corresponding feature `index.ts`. Exact production registration is in [INTEGRATION.md](INTEGRATION.md).

Repository configuration lives at `.amble/environments.json`. The injected adapter reads and
writes through the existing project filesystem gateway, including bounded reads, containment
and revision-aware imports. It resolves directories from the host workspace/project registries;
RPC input never supplies an execution path. Runtime records live in the injected host-private
directory, one atomic file per hashed project/workspace scope, with private permissions.

The process runner requests owned-tree cleanup when the command leader exits and waits for
closed result streams plus confirmed cleanup before accepting its exit result. The Windows
job helper intentionally remains alive until this explicit stop; leader exit alone is not
proof that descendants stopped. A missing helper or failed cleanup leaves the result Unknown.

The current runtime retains its original recipe snapshot and hash for later cleanup even
after repository recipe edits. Records and operation IDs survive reconnection and restart.
A started operation is written before dispatch. IDs cannot execute twice, and binding the
same operation ID to another review is denied. History is capped at 1,024 operations per
workspace; it refuses more operations rather than evicting replay protection.

## Recipe format

```json
{
  "version": 1,
  "recipes": [
    {
      "id": "development",
      "name": "Development machine",
      "create": {
        "file": "node",
        "args": ["scripts/environment.cjs", "create"],
        "timeoutSeconds": 300
      },
      "suspend": {
        "file": "node",
        "args": ["scripts/environment.cjs", "suspend"],
        "timeoutSeconds": 60
      },
      "resume": {
        "file": "node",
        "args": ["scripts/environment.cjs", "resume"],
        "timeoutSeconds": 300
      },
      "destroy": {
        "file": "node",
        "args": ["scripts/environment.cjs", "destroy"],
        "timeoutSeconds": 120
      },
      "reconcile": {
        "file": "node",
        "args": ["scripts/environment.cjs", "reconcile"],
        "timeoutSeconds": 60
      }
    }
  ]
}
```

Commands are executable/argument arrays. Shell syntax works only if the reviewed executable
explicitly starts that shell. No interpolation or provider installation occurs. There are
at most 32 recipes in a 64 KiB file. IDs are unique. Create and destroy are required;
suspend/resume must be configured together. A command timeout is 1–1,800 seconds.
The host injects the permitted process environment through the existing credential owner;
the recipe file has no environment or credential field. Keep secrets out of command arguments.

Each command receives exactly one JSON line on stdin:

```json
{
  "schemaVersion": 1,
  "scope": { "projectId": "project", "workspaceId": "workspace" },
  "runtimeId": "stable-runtime-id",
  "operationId": "unique-operation-id",
  "action": "create"
}
```

Later actions additionally receive `resourceId` when known. Provider scripts must use the
stable `runtimeId` to locate resources after a lost create response, and must implement their
own provider idempotency using `operationId`. The host's idempotency prevents duplicate local
dispatch; it cannot prove what a provider did after a network loss. Recipe script files are
ordinary project code; the review binds executable/arguments/configuration and runtime
revision, not the transitive contents of an arbitrary executable or script. Trust the reviewed
repository and use immutable provider tooling when that distinction matters.

Create and resume must emit only one JSON object on stdout, no more than 32 KiB:

```json
{
  "schemaVersion": 1,
  "resourceId": "provider-resource-id",
  "connection": {
    "type": "ssh",
    "host": "dev.example.test",
    "port": 22,
    "username": "developer",
    "projectRoot": "/workspace"
  }
}
```

An existing Amble connection may instead be returned as:

```json
{
  "schemaVersion": 1,
  "resourceId": "provider-resource-id",
  "connection": {
    "type": "amble",
    "connectionId": "existing-connection-id",
    "projectRoot": "/workspace"
  }
}
```

SSH passwords, pairing codes, identity files, proxy commands and arbitrary userdata are
rejected. Connections go through the injected read-only validation policy. Resource ID and
project root must remain stable on resume. The runtime inventory includes only connection
type; only an explicit authorized Connect request returns its scoped descriptor to the
existing client connection owner. SSH opens the existing form prefilled and retains its
authentication and host-key review. Amble opens an existing saved connection.

Suspend/destroy must emit exactly `{"schemaVersion":1,"state":"suspended"}` or
`{"schemaVersion":1,"state":"destroyed"}`. Reconcile emits
`{"schemaVersion":1,"state":"running|suspended|destroyed|unknown"}` with optional `resourceId`
and `connection`; a lost create requires both to recover running/suspended. Provider state
is a recipe assertion, not an independent availability, billing or health check.

## Review, recovery and disposal

The host checks `daemon.manage`, developer role and current project/workspace access before
parsing/dispatch, before spawn and before outgoing data. A review belongs to one Session,
scope, command, recipe hash and runtime revision, expires after five minutes and is consumed
once. Create also binds the exact repository-file hash. Lifecycle uses the retained runtime
recipe. A revoked session loses reviews and its owned local processes are cancelled.

Cancellation, timeout, bad output, nonzero exit or unconfirmed cleanup produce **Unknown**.
There is no automatic provider cleanup or retry. Unknown allows reviewed reconciliation or
reviewed destroy, using the stable runtime ID even when no provider result was captured.
Startup changes incomplete intents to Unknown without running commands. Reconnection refreshes
durable state; the UI calls it Last reported. If the final state write fails, the prior intent
is retained and a subsequent refresh changes it to Unknown.

The command runner composes Amble's owned process groups/Windows job helper, drains stderr
without retaining it, bounds stdout and awaits owned process cleanup. Disposing a Session
cancels only its owned commands; disposing the host cancels all owned commands. This stops
local command processes, not independently provisioned remote compute. That compute remains
visible through its retained recovery record.

## Retention map

| Existing capability/data                                        | Owner after this addition                                                                                  | Evidence                                                            |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Workspace/worktree creation, source checkout and archive guards | Existing workspace provisioning and worktree owners; selected recipes are offered after workspace creation | Production wiring instructions; no calls that replace provisioning  |
| SSH authentication, host keys, pairing and saved connections    | Existing client AddHost/SSH/host runtime owners, only after explicit Connect                               | Scoped descriptor schema and connection handoff tests               |
| Agent and app preview lifecycle                                 | Existing independent owners                                                                                | This feature imports neither orchestration nor app process managers |
| Repository and editor changes                                   | Existing filesystem gateway plus retained per-scope draft model                                            | Filesystem CAS/path denial fixtures; partial-edit and refresh tests |
| Runtime recovery across restart                                 | Host-private runtime records and pinned recipe snapshots                                                   | Persisted process-fixture lifecycle/reconciliation tests            |
| Running command disposal                                        | Existing owned process launcher                                                                            | Actual fixture process-tree cancellation test                       |
| Account/provider credentials                                    | Existing injected host environment and connection owners                                                   | No account mutation or credential storage API in this module        |

## Validation and remaining acceptance

See [VALIDATION.md](VALIDATION.md) and scoped logs under
`output/orca-integration-20261020/workspace-environments/`. Source tests use only temporary
local filesystem/process fixtures. No real recipe, paid compute, provider account, SSH login,
pairing, artifact build or installed-device acceptance is performed during development.
The feature is a late candidate excluded from the current Stage2/test build. Parent-owned
production registrations and live themed source-preview acceptance remain required before
claiming a reachable shipping workflow. Do not advertise the capability until those owners
are wired and verified. Third-party notice: `legal/third-party-notices.txt`.
