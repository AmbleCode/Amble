# MLflow experiments for Amble (formerly Amble)

An optional, installable directory plugin. It implements a native **Experiments**
workspace/Explorer panel and **Open MLflow experiments** Command Center action.
All vendor traffic runs in the plugin subprocess through shared validated RPCs.
There is no MLflow, Python or browser component dependency.

The source package includes its Apache-2.0 `LICENSE` and the
retained foundation notices. Public download, successor package checks and
installed/live-service acceptance remain pending. It adds no MLflow runtime or
automatic service setup.

## Use

After an owner explicitly installs this directory through Amble's existing Plugins
workflow, open **Open MLflow experiments** in the selected workspace. Enter the
tracking server's HTTPS origin; loopback HTTP is allowed for host-local servers.
An optional bearer token is submitted once and saved in host-owned plugin data.
Saving with a blank token removes authentication. **Save connection** stores the
configuration; the experiments request establishes availability or shows a failure.

Select an experiment, select up to four runs, then compare parameters and latest
metrics. Choose **View history** on a metric for timestamped points. Next/first page
actions preserve selections; each page replaces the displayed page rather than
growing an unbounded result list. Refresh is manual. **Disconnect** removes this
workspace's saved connection and aborts its pending reads; MLflow data is untouched.

The daemon resolves `localhost` and reaches the tracking server. A paired client
would use the same authenticated RPC path; it does not need direct access to the
tracking origin. This source implementation does not establish paired-device or
physical mobile acceptance.

## Authority and storage

- Existing generic RPC permission remains `daemon.manage` (Owner). Developer,
  merely paired and app-only sessions cannot invoke these handlers or receive
  their responses.
- Every operation refreshes the actual workspace, checks its project, active
  identity and location before and after async work, and checks the connection
  revision. Comparison/history also recheck between dependent reads.
- Per-workspace files live in `server.host.dataDirectory`, named with hashed
  project/workspace IDs and bound to a hash of the live workspace location. Atomic
  writes request POSIX directory mode 0700 and file mode 0600; Windows inherits
  the host data directory's ACL. Credentials are plaintext host-private data,
  not an OS keychain secret. Host access and backups retain their usual authority.
- No ambient environment tokens, project credentials, raw client fetches,
  redirects, artifact downloads or subprocesses. Errors contain fixed diagnostic
  messages instead of upstream response bodies, URLs, paths or credentials.
- Host/workspace drafts and selections survive panel navigation for the client
  entry's lifetime. Bearer input clears after save and when switching scope;
  credentials are never returned by the server. Reload/unload clears client state;
  the host connection survives. Explicit connection changes reset experiment/run
  selection, keeping IDs from one server from becoming selections on another.
  Plugin removal retains host data under Amble's
  existing storage policy; disconnect first to remove a saved connection.
- There is no polling. Hidden surfaces disable automatic queries; in-flight RPCs
  are fenced by their query key and server scope. Plugin shutdown and connection
  changes abort owned HTTP reads. Closing the panel does not affect agents,
  previews, or training.

## API and limits

Uses MLflow's official [REST API](https://mlflow.org/docs/latest/api_reference/rest-api.html):
`experiments/search`, `runs/search`, `runs/get`, and `metrics/get-history` under
`/api/2.0/mlflow/`. Search POSTs are reads; the plugin has no tracking-write action.
Run lookup verifies both returned run ID and experiment ID. History verifies the
metric belongs to that run and all returned points match the selected metric.

Requests have a 10-second deadline, at most eight concurrent requests per workspace,
and a 2 MiB limit while streaming decompressed responses. Combined outgoing results
are also limited to 2 MiB. Pages allow 50 experiments, 25 runs, or 100 history points;
runs allow 200 parameters and 200 metrics, with bounded keys/values. Servers that
ignore pagination and exceed these limits fail visibly. History supports MLflow's
string encodings for nonfinite values and integer timestamps/steps. No downsampling,
filter language, URL subpath servers, basic auth, browser SSO, run writes, advanced
MLflow web UI, model registry, or artifact browsing is implemented.

## Author checks

Manifest range: `>=0.11.2 <0.12.0`, matching the checked public SDK. Standalone
`package.json` and `tsconfig.json` describe author dependencies; the plugin itself
uses only host-provided runtime modules and Node APIs. No build step is required
for directory installation. Do not install/activate it as part of source validation.

From this repository root, with its prepared dependencies:

```powershell
node app/node_modules/typescript/bin/tsc -p app/plugin-examples/research-mlflow/tsconfig.json --pretty false
node app/node_modules/vitest/vitest.mjs run --config app/plugin-examples/research-mlflow/vitest.config.mts
node app/node_modules/vitest/vitest.mjs run --config app/plugin-examples/research-mlflow/vitest.browser.config.mts
```

Node fixtures use real local HTTP sockets and temporary host storage. They verify
pagination, persisted/private credentials, actual request shapes, workspace denials,
revocation/location changes, stale revisions, redirects, response limits, malformed
data, run/metric scope, timeouts, disconnect and cleanup. The authority test imports
Amble's existing host authorization owners without modifying their policy.

The browser fixture mounts the real public SDK hooks and React Native web controls
with actual Amble light/dark themes. Its RPC fixture validates real shared contracts;
the socket adapter is tested separately. The public native TextInput's no-sheet web
implementation is mapped to its actual RN-web input. Captures are generated into
`evidence/` (ignored). Browser fixtures do not prove an installed native host/client,
a physical phone, or interoperability with a running MLflow service. Coordinator
records static directory compilation/isolated loading and repository-wide gates.

## Retention map

| Capability                         | Entry point and owner                           | Evidence                                                         |
| ---------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------- |
| Configure/disconnect               | Experiments, per-workspace host plugin storage  | Socket/storage fixtures and browser flow                         |
| Experiment/run pages               | Experiments, MLflow record owner                | REST request and pagination fixtures                             |
| Compare parameters/metrics         | Select run checkboxes, up to four               | Fresh run scope tests and native browser flow                    |
| Metric history                     | Metric's View history action                    | Membership/paging fixtures and browser flow                      |
| Agent, App and training lifecycles | Existing independent owners                     | Plugin contains no agent, preview or process lifecycle operation |
| Advanced MLflow actions            | Existing separately managed MLflow installation | Outside this read-only plugin                                    |

No existing Amble feature is moved or removed. No MLflow implementation is vendored;
the REST service remains the data owner. No plugin publication or production
installation is implied by this directory.

`NOTICE.md` records source and license scope; `LICENSE-PASEO.txt` preserves the
inherited plugin-example license.
