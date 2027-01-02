# Local model setup (runner detection)

Answers what a local-model setup still needs. `inspectLocalModel` probes the runner
and returns a checklist in the same shape the store release wizard uses.

- Ollama: the local API at `127.0.0.1:11434` detects a running app even when its CLI
  is absent from PATH; CLI probes distinguish an installed but stopped runner.
- LM Studio: `lms --version` and `lms ls`.
- A probe that fails reads as "not ready" instead of throwing, so the guide never shows a
  dead end.

The checklist is runner installed, runner running, a model downloaded, and an
agent-configured item kept `manual` because Amble cannot see an agent's config on the host.
Readiness for the guide means the first three are satisfied; the agent step never blocks it.

Ollama is installed and started by the user. The checklist links to its official
download. No recipe is advertised. The legacy `localmodel.install.request` receives
a failed response with official-install guidance and executes no command.

The host advertises `server_info.features.localModelSetup`; the app hides the checklist for
older daemons. The `localmodel.inspect.request` / `localmodel.install.request`
pair requires `daemon.manage`.

## Discovery and saved models

`LocalModelCatalog` in the public `index.ts` now owns discovery, manual connection,
add, test, reconnect/list and remove through `localmodel.catalog.request`. Both request
and response require `daemon.manage`; the host advertises `localModelCatalog`.

The `integrations/local-models` adapter owns bounded native HTTP and normalized metadata.
It concurrently checks only loopback defaults 11434, 1234, 8080 and 8000 (IPv6 fallback),
never the LAN. Explicit manual addresses may be remote. Redirects, URL credentials,
query strings and fragments are rejected; response size and time are bounded. Provider
identification uses response evidence, never just a port. Ollama metadata is requested
for the selected model, and unknown capabilities remain unknown. Diagnostics omit keys,
prompts, raw response bodies and sensitive addresses.

Discovery never saves configuration. Add validates metadata without unnecessarily loading
a model; explicit Test, or a server without model discovery, uses a one-token completion.
A model on another computer is saved as a provider named after that computer: the user's
server name, else the address host. Only a model on the host itself reads as
`Local · <runner>`. Saved records are existing OpenCode-derived provider profiles in
`DaemonConfigStore`,
with exact model IDs and canonical compatible base URLs. Secrets remain host-side in the
existing provider environment storage and are not included in catalog responses. OpenCode
gets a profile-owned server manager and a restricted compatible-provider configuration;
cloud profiles retain their existing lifecycle. Availability is rechecked by catalog
refresh and before agent sessions/turns. Missing and offline models remain manageable.

No cross-provider model equivalence is guessed. The setup guide and manual connection
remain available. Amble never launches or stops the user's Ollama process.

## Hardware-aware model fit (2026-09-20)

`recommendation.ts` answers which approved local artifact this computer can actually run.
`readLocalModelHardware` reads only the host's own CPU count/model, platform, arch and
total/free memory; Apple Silicon reports as unified memory and every other accelerator stays
`unknown`. The budget is the lesser of 25% of total RAM and 60% of free RAM (PRD §11).
`APPROVED_LOCAL_MODELS` is the Granite 4.2 3B/8B/30B table with Q2/Q3/Q4 artifacts;
`artifactBytes` is the download and `estimatedWorkingSetBytes` adds KV cache and runtime
overhead, and the two are never conflated. The highest-quality artifact whose working set
fits is recommended; when none fits, the host reports the remote provider the user already
configured (managed provider first, then remote bindings) instead of suggesting a model it
cannot run. The service also reads saved local profiles and marks a fit `installedModelId`
when a saved id names Granite, the tier and the quantization. That is a name heuristic, not
provider equivalence, and the matched id is reported so the user can judge it.

### Graphics memory (ADR-0495)

On Windows and Linux hosts the result also carries `graphics`: the cards in the computer
running the daemon and an estimate of which models fit the largest one. Windows reads the
driver's 64-bit memory size from the registry for cards that are present. Linux reads amdgpu
sysfs and, for NVIDIA, the driver's own `nvidia-smi`. Intel and nouveau on Linux publish no
total. Anything unreadable is reported as unknown. A model fits when its estimated working set
is at most 90% of the card; saved models on this computer are estimated at 1.25 times their
size. Several cards are not added together. It only informs: no model is hidden or blocked and
the RAM-based recommendation is unchanged.

`LocalModelRecommendationService` caches the result for five minutes and recomputes on
expiry or an explicit refresh. It never checks model channels, downloads, activates or rolls
back; the recompute only re-reads local memory and existing provider configuration. Every
result is `provisional` until the host runs its own representative benchmark (PRD §11).

The RPC pair `localmodel.recommendation.request` / `localmodel.recommendation.response`
requires `daemon.manage`; the host advertises `server_info.features.localModelRecommendation`.
The app's `features/models/model-recommendation` composes the surface into the existing Local Models
sheet and re-requests once the host's cached result expires. Real GPU/accelerator-aware
benchmarking and memory-pressure throttling remain open.

## Explicit Ollama model download (2026-09-22)

`ExistingOllamaModels` probes only the fixed local Ollama API and never installs,
starts, stops or configures it. `MANAGED_OLLAMA_MODELS` pins the reviewed Granite
4.2 3B Q4_K_M tag, exact 2,244,023,965-byte blob total, Apache-2.0 license and
the SHA-256 computed from the saved 825-byte raw manifest. The registry omitted
the digest header and rejected digest-addressed GET, so the adapter pulls by tag
and verifies the full digest reported by `/api/tags` afterward.

`ManagedLocalModelAcquisition` requires exact model ID, license and byte-size
confirmation and checks disk headroom when the user's Ollama storage volume can
be identified. The bounded API adapter reports progress and supports cancellation;
failed work stays retryable without deleting the user's models or partial blobs.

`localmodel.managed.request` supports status, explicit pull and cancel through
`daemon.manage`, with per-session job visibility and revocation on disconnect.
`server_info.features.localModelManaged` gates the new sheet section for old hosts.
The UI reviews size and license before Download model, shows progress and cancel,
then sends the user to the existing Scan/Add/Test/Use path. Test runs real inference
through the catalog; no model or runner is downloaded on inspection. The shared
provider installer and `prepareFixedArtifact` are not used for Ollama.
