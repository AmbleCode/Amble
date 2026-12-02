# Amble app-preview setup

Public entry: `@getpaseo/server/app-preview` → `inspectPreview(directory)`.

Native project discovery composes through the separate
`@getpaseo/server/native-app-preview` public entry. `inspectPreview` reports its bounded,
read-only target inventory under `nativeProject`, while native host prerequisites are exposed
by `preview native-status`. The native feature's build/launch adapters are composed by the
workspace host/control session and authenticated client-preview transport; paired-client
acceptance remains a separate gate. See its [feature guide](../native-app-preview/README.md)
for current acceptance limits.
The native feature remains independently replaceable and does not
change the existing workspace process, preview transport, or agent owners.

This feature reads local project metadata and classifies a detected preview as
`web-service`, `static`, `native-required`, or `unsupported`. It owns no workspace registry,
agent session, transport or capture permission. Its static service payload is launched and
stopped by the existing workspace terminal owner. Explicit local setup
can create a new service configuration; inspection and planning remain read-only.
The CLI composition lives in `packages/cli/src/commands/preview/`.

```sh
amble-foundation preview inspect /path/to/project --json
```

Before installing the staged CLI, use
`node app/packages/cli/dist/index.js preview inspect /path/to/project --json`
from the Amble repository. Build the foundation server and CLI first.

`classification.ts` owns framework, package-manager, script and static-entry precedence.
`inspect.ts` owns bounded metadata reads and marker discovery. `package.json` is limited to
128 KiB; malformed metadata and markers resolving outside the project fail explicitly.
This is local inspection of a caller-selected directory, not a replacement for the host's
authorization/filesystem gateway. The CLI rejects `--host`.

The existing `read_project_config_request` optionally accepts `previewPort` and returns
`previewPlan` on a successful read. Its `workspace.read` permission and active registered
project-root check run before inspection. Requests without `previewPort` do no extra preview
work; inspection failure returns a manual-plan reason without failing the config read.
No write or launch is performed. Both wire fields are optional so existing clients and
hosts retain their configuration-read contract. The daemon advertises
`server_info.features.amblePreviewPlanning`. The SDK's
`readProjectPreviewPlan({ repoRoot, port, requestId? })` checks this capability before sending
the request, validates the port, and returns the config read result including the proposal.
Older hosts get an update-required error, without fallback RPCs. Project settings composes
`packages/app/src/features/app-development/app-preview/setup.tsx` for empty script drafts. Proposals require
an explicit Add to draft action and the existing Save action. The two focused real-browser
tests pass for draft/save preservation and invalid-port correction; native-device validation
remains pending.
Permissions remain daemon-wide; this is not per-device/project remote isolation.

The inspection result describes detected metadata, not an executable launch plan. An existing
`amble.json` or `paseo.json` is reported but never rewritten or superseded. Native-required does not mean
native build, launch, video or input is implemented. Static does not mean files have been served or approved for
remote access. Capacitor's web layer does not include native plugins.

## Heuristic readiness detection (no AI)

Workspace script discovery now composes this detector for recognized web
packages through [project-scripts](../project-scripts/README.md). It also links
project commands from other task files to the existing Scripts menu without a
configuration write. The detector honors a supported `packageManager`
declaration before lockfile inference. Saved services remain authoritative.

`readiness.ts` is the detailed, model-free detector. It takes `ReadinessFacts` (parsed
`package.json`, the present marker files and bounded config text) and returns a
`ProjectReadinessReport`: detected project type, package manager, start command, port,
web-servable, loopback preview URL, mobile blockers, the exact recommended workspace
service, the uncertain items and the manual steps. Every finding carries a
`high`/`medium`/`low` confidence and the reason it was reached. The module imports nothing,
so it cannot reach a provider or network.

Detection covers Vite, Next, Nuxt, Astro, SvelteKit, Remix, Angular, CRA, webpack, Expo,
React Native, static HTML, Python, Go, Rust and Docker/compose. Ports prefer an explicit
`--port`/`PORT=`/config value, then the framework default (pinned in the command where the
tool supports a port flag), then a caller fallback. Blockers name a non-loopback bind
address, HTTPS, an auth layer and a custom HMR host; warnings do not stop a safe apply.

`decideReadinessApply` is the single auto-apply gate. Only a fully high-confidence web
service (recognized type, known script, pinned port, no blocker) is applied without
confirmation; anything else is a proposal or a manual checklist. `prepareProjectReadiness`
runs that gate and writes a new `paseo.json` only when no config exists. The daemon calls it
from `handleProjectAddRequest`, so adding a Vite/Next/Expo-web/Astro/Nuxt/SvelteKit/Angular
project prepares a `scripts.preview` service without editing project source or invoking any
model. CRA reports `propose` because its port comes from the `PORT` env var, not a flag.
`inspectPreviewLaunch` runs the same gate, so the app's Detect/Prepare flow only receives a
`ready` plan for an apply-level result.

`inspectPreview` also returns the report under `readiness`; the report struct is a server
type, not a wire field, so no protocol change is involved.

`inspectPreviewLaunch(directory, port)` and `preview plan <path> --port <port> --json`
propose a `scripts.preview` service configuration for standard Vite, Next, Astro and Expo
commands. Flutter projects with contained `pubspec.yaml`, `web/index.html` and
`lib/main.dart` markers propose `flutter run -d web-server --web-hostname 127.0.0.1
--web-port <port>`. The host must have a working Flutter SDK and compatible web
dependencies; marker inspection does not validate Dart code or native plugins.
Custom Dart entrypoints require manual configuration. A detected `build/web/index.html`
can also be served as static output when the default development target is absent.
Static entrypoints propose the bundled `paseo preview serve <root> --port <port>`
command without installing dependencies. The explicit port matches the app and service proxy; generated commands bind to
loopback. Review the proposal before using it: neither files nor processes are created.
Existing project configuration, custom flags, compound commands and non-web surfaces require
manual configuration. Package scripts remain trusted project code, not sandboxed execution.
The CLI's JSON response contains the proposal under `plan`; `ready` means a configuration
can be proposed, not that dependencies, port availability or runtime readiness were tested.

After reviewing a plan, `preview configure <path> --port <port> --json` creates a new
`paseo.json` using that plan. The public function is `configurePreview(directory, port)`.
Exclusive creation rejects existing files, links and competing setup attempts; it never
merges or overwrites configuration. It does not install dependencies, create a workspace,
start a service or publish a URL. A write or disk-sync failure is reported; inspect any
partially created file before retrying. Existing configs always require manual review.
Use the normal workspace and script commands to run the configured service.

For Flutter development previews, wait for the terminal's `is being served at`
message before opening the preview. Flutter can serve HTTP before its debug
connection is initialized; if opened early, reload after that message. Use one
preview client for this debug session. The September 13 Flutter 3.47.2 check
starts the exact proposed command through a managed workspace service, increments
the real counter through the Amble proxy at 390px and verifies listener shutdown.
Live-edit hot reload, multiple simultaneous Flutter debug clients, native plugins
and paired Flutter viewing remain unqualified. Built `build/web` output can use
the static helper without this debug-session requirement.

Use the existing Amble script editor for custom commands and multiple named services;
do not recreate the legacy startup editor or runtime manager. The proposal UI is integrated.
The static helper serves common web assets from the detected directory on loopback, with
no directory listing or SPA route fallback. The existing path boundary rejects symlink escapes;
dotfiles, project/CLI metadata and unsupported file types are unavailable. Responses disable
caching; edits appear on the next load. Static state-preserving HMR is not implemented.
Focused real HTTP tests cover content updates, denied paths, private metadata, and occupied
ports without interrupting the existing listener. CLI tests cover local-only validation,
error sanitization and signal-handler disposal. Full workspace and physical static preview
acceptance remain separate gates. Legacy manifest fields require individual capability review,
not automatic translation. See the root repository's `docs/architecture/legacy-cutover.md`.
