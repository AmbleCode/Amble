# Local models

`index.ts` exposes the discovery-first sheet and contextual entry button. Providers
uses this sheet from one **Local models** button and supplies `onReadSetup` for
its in-sheet **Setup guide** action. `model.ts` owns its asynchronous state; `sheet.tsx` renders existing themed controls. The
connected wrapper uses the current host client, provider snapshot and normal model
preferences. Discovery results never enter the normal selector until explicitly added.

Opening an empty collection starts discovery. Added models instead open management,
with explicit selection, reconnect, details and removal. Opening and returning to the
app refresh availability (focus refresh is throttled to 30 seconds). Closing invalidates
late responses. Manual connection starts with an address; authentication and advanced
fields appear only when requested or needed. A server on another computer becomes a
provider named after that computer (its server name, else its address host), so it
stays a separate provider from the host's own local models.

The sheet also composes `features/models/model-recommendation` at the top: when the host advertises
`localModelRecommendation`, it shows the best approved model this computer can run, or a
configured remote fallback, and re-requests once the host's cached result expires. The
recommendation never downloads or saves anything; adding a model still goes through the
existing discovery/add path below it.

All networking runs on the connected daemon, so “this computer” means that host,
including when this UI is used from a paired phone. `localModelCatalog` feature gating
keeps older hosts on the existing guide. Management RPCs require `daemon.manage`.
Local inference uses the existing OpenCode provider; its setup sheet is offered if the
runtime is missing. No model weights or runners are downloaded automatically.

When the host advertises `localModelManaged`, `ollama-download.tsx` checks the
user's Ollama service on the connected computer. It offers the official Ollama
download when absent. A Granite model pull requires review of the exact license
and download size, then shows progress, cancel and retry. A verified pull leads to
the existing Scan/Add path; the catalog's Test requests a real inference reply,
and Use Model saves the normal selection. Amble does not install, launch or update
Ollama. Older hosts keep their existing guide and catalog.

Tests cover state cancellation, add failure, saved selection and discovery, plus the
real shared controls at 320/640 px through discovery, add and use. Provider/network
responses are fixtures; live runner inference and installed-device behavior require
separate qualification.

## Add Local Model presentation (2026-10-02)

The sheet leads with discovery status, then groups Ollama and LM Studio setup in
responsive cards. `setup-card.tsx` supplies the shared runner presentation; the
existing `OllamaDownload` owns its status, review, pull and cancellation state.
The duplicate Ollama download links now share one **Set Up Ollama** action to the
same official URL. Network search and manual connection share a bordered group.
The shared adaptive sheet owns scrolling and a persistent Setup guide / Close
footer. Cards wrap at narrow widths; compact devices retain larger setup controls.

Recommendations, managed downloads, saved-model actions, manual drafts and all
host gates keep their existing owners. The discovery section is imported through
its public entry point. See the [retention map and validation record](../../../../../../docs/implementation/local-model-redesign-20261002.md)
and [concept/capture comparison](../../../../../../docs/design/ui-comparisons/README.md#local-models).

`provider-groups/index.ts` groups snapshot entries for display by connected
computer and the host's optional opaque `localEndpointKey`. An older host has no
key, so each saved provider remains its own row. The helper keeps source order
and reports mixed status without calling the whole endpoint Ready. It never
changes provider IDs or saved preferences.

Retention map: on a host without the one accounts list, the Connections row shows one endpoint
with its model names and one **Manage endpoint** action; on a current host Connections has no
endpoint row, and the Providers tab's **Local models** button opens the same Local Models
sheet. That sheet holds each model's Use, Reconnect, Test, details, connection settings and
Remove actions. The Agent software endpoint disclosure retains each model's
provider details, enable switch, setup action and removal menu. The shared
model browser groups the heading but leaves each model row's own provider ID
for selection, profiles and saved agents. Remote source cards and the picker
group the heading while saved `{sourceServerId, provider, model}` tuples remain
exact. Host permissions and offline/older-host gates remain at their owners.
