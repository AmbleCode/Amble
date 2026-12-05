# Community extension discovery

## Unified Plugins inventory (2026-10-26)

On hosts advertising `pluginKinds`, Settings > Plugins is the single inventory for
installed interface plugins and tool extensions. This catalogue remains the
discovery/demo owner inside that page: search, curated cards, community details,
downloads, VSCodium and Teams controls are unchanged. The Extensions address stays
valid and lands on the Plugins page with the **Tool extensions** filter. Older hosts
keep this catalogue as their Extensions destination. Listing still does not install
or enable code. See
[the unification record](../../../../../../docs/implementation/plugins-extensions-unification-20261026.md).

## Extension detail and demos (2026-10-25)

Every row (VSCodium, built products, community listings) opens a detail view with
**View details**. Where the container is at least 860px wide the list stays on the
left and the detail fills the right pane; narrower, the detail replaces the list
with **Back to extensions**, and search, platform filter and the open row return
unchanged. Browsing never installs, enables or contacts a computer; the demo reads
only bundled files and, for an optional video, a Amble release download.

Built products order the detail by the decision being made: identity and install
state, **Demo**, **What agents can do**, **Requirements**, **Set up**, then the next
action (`ExtensionActionPanel`: Manage in Plugins, Download extension, Verify
checksum, View release downloads, or the held/unpublished state). Installed state
comes from the selected computer's plugin list (`use-installed-extensions.ts`, the
same query as Settings > Plugins); an unreadable computer shows one notice and no
guessed badge.

### No experimental gate (2026-10-31)

The former Experiments row, `ExtensionsGate` and `OpenExperimentsButton` are gone.
Extensions, Plugins and the coming Add-ons destination are always reachable; browsing
and management do not depend on an experimental switch. See
[the settings record](../../../../../../docs/implementation/settings-simplification-20261031.md).

Owner direction (2026-11-02): add-ons are always on. The per-computer `pluginsEnabled`
execution switch is retired and the host no longer reports `EXTENSIONS_DISABLED`;
Settings > Plugins shows the old switch only for an older host that reports it off.
See the [host contract](../../../../server/src/features/agent-tools/agent-extension-tools/README.md).

### Supplying a demo

See [Plugins: demo metadata](../../../../../docs/plugins.md#demo-metadata) for the
manifest/catalog contract and limits. The detail leads with the locally bundled demo,
then requirements and the existing install/download/manage action. Missing, invalid or
unbundled metadata shows **No demo available yet**. Viewing the demo performs no host RPC,
installation or remote media fetch. Existing installed-status and availability owners
remain separate.

`demo.ts` normalizes the new metadata and the earlier `recordedVersion`/image-step format;
`demo-view.tsx` owns image navigation, keyboard support, text alternatives, image errors
and reduced motion. `demo-media.ts` is the static asset map Metro requires. Register
still images under `assets/demos/<id>/`, with matching package copies under
`assets/demo/`; the catalog check verifies byte equality and the 600 KiB image limit.
`assets/demos/README.md` records capture provenance and gaps.

Tests: `demo.test.ts`, `demo-view.test.tsx`, `demo-view.browser.test.tsx`,
`demo-video.web.test.tsx`, `public-addons.test.ts`, and the server's `manifest.test.ts`.

## Icons and release downloads (2026-10-19)

All eight product packages declare local `assets/icon.png` artwork, include its
license and bundle identical catalog PNGs. VSCodium and published Teams preview.3
retain their existing marks. Community monograms and the public schema remain.

The anonymous bounded check reads only Amble's fixed public GitHub release API.
A Amble release supplies the shared extension set when it carries
`amble-extensions.json` and `SHA256SUMS-extensions.txt`. A package released on its
own also resolves through an exact `releaseTag` in `built-catalog.json`, which
must publish `<id>-<version>.zip` plus `SHA256SUMS-<id>.txt` or the shared
checksums file. The newest release may be either kind: a non-`vX.Y.Z` tag no
longer fails discovery, and each declared tag is read separately. An exact
package version, official asset URL, SHA-256 digest and checksum asset are
required before **Download extension** and **Verify checksum** appear. Held
products remain held. Loading and unavailable checks have distinct states;
Refresh retries both public sources. Hidden panels abort discovery and late
responses cannot update them. Previously accepted links remain with an
unavailable notice after a failed refresh. Browsing and downloading do not
install or enable plugins. Before publication, **View release downloads** opens
the public release history.

The desktop release prepares source ZIPs through the existing delivery audit,
requires complete exact-input qualification before native release builds, stages
all downloads alongside the installers and verifies public bytes after upload.
See the [release delivery record](../../../../../../docs/implementation/extension-downloads-20261019.md).
The historical source-candidate descriptions below retain their original scope.

## Built product catalogue (2026-10-18)

Marketplace's **Browse extensions** disclosure composes this existing owner with
an optional selected computer, so browsing also works before pairing. Its retained
child inherits parent visibility and preserves search when collapsed; the project
catalogue remains mounted. `built-catalog.json` accounts for Teams, Terminal Appearance, GitHub panel,
MLflow, marimo, Video editor and Amble Design (Context, Git Insights,
Perspective and Offline Dictation were retired; see the end of this file). VSCodium retains its
desktop-owned download/install/lifecycle card. Built packages participate in the
same search and desktop platform filters as other curated entries, independently
of community registry availability. Teams remains visible when disconnected,
unauthorized or incompatible; its status explains what prevents use. Actual
installation/execution authority and strict prerelease compatibility are unchanged.

Every product exposes **Setup and availability**, including requirements,
external tools, platform limits and remaining distribution work. Candidate packages
have no invented Download link. Agent Teams preview.3's real published download is
retained separately from the unqualified People preview.5 source; its product range
excludes 0.1.8-test. New source candidates for Teams, Context, Git Insights and
Whisper explicitly admit that one test prerelease while keeping their existing
stable ranges and capability gates; they need successor package checks before
publication. Perspective's unresolved bundled-WASM redistribution hold is
explicit. This catalogue change does not publish or install any package.

Run `node scripts/check-built-extension-catalog.mjs` from the repository root to
check source/package metadata and completeness. The check classifies all 24
manifest directories as eight products and 16 author recipes. A newly introduced
package fails until explicitly classified. Withdrawn GitDesktop and removed ntfy
are not restored. See the [inventory and evidence record](../../../../../../docs/implementation/built-extension-catalogue-20261018.md).

Terminal Appearance's outgoing catalogue admission additionally requires the
viewing source's negotiated `plugin_terminal_appearance_v1` and generic plugin
requirements capability. Only the app advertising its actual bridge opts in;
bare SDK clients omit the flag. Host installation and viewing-client compatibility
remain distinct. Appearance changes affect the viewing device.

The historical checks below describe their recorded inputs. The expanded
catalogue's component/browser and navigation validation is recorded separately.

## First-party add-on feed and updates

`public-addons.ts` reads the public first-party feed (`AmbleCode/extensions` `addons.json`, fixed
URL, anonymous, 256 KiB). A feed entry is metadata plus one release artifact; reading it installs
nothing.

- A plugin the app does not bundle is added to the catalogue.
- A plugin the app bundles is updated to the feed's version only when `acceptFeedUpdate` holds:
  same ID and category, the bundled entry is not held, the version is strictly newer by SemVer
  precedence (`plugin-version.ts`: `0.1.0-preview.2 < 0.1.0-preview.10 < 0.1.0`), the licence is
  MIT or Apache-2.0, and the artifact is exactly
  `https://github.com/AmbleCode/amble-releases/releases/download/<tag>/<id>-<version>.zip` with
  that release's `SHA256SUMS-extensions.txt` or `SHA256SUMS-<id>.txt` and a SHA-256. Otherwise
  the feed entry is ignored and the bundled entry stands. An equal or older version never
  replaces it.
- An accepted update takes the feed's version, name, summary, reason, requirements, setup,
  release tag and download, plus its demo and agent operations when the feed has them; anything
  the feed does not carry (overview, data access, credits, directory, manual steps) stays as
  bundled.

`installed-state.ts` takes an installed add-on's version from the host's `addonVersion`, which
the host reports for its own release installs and for a bundled add-on's shipped copy (none ships
since 2026-12-02: Amble Design and Video Editor are downloaded on demand); hosts that do not report it fall back to the release folder name,
`<home>/addons/<id>-<version>-<8 hex>`. Plugins installed any other way (Git, npm, a local folder)
are never offered an update here. Bundled add-ons follow the same rule as other plugins: their
catalogue entries are `addon`, not held, so a newer feed version offers **Update to X**. When the catalogue version is newer, the row shows
**Update available** and the detail offers **Update to X**. Nothing changes until the person
chooses it; the update uses the same verified download, checksum and host install as Install,
and the host replaces only its own earlier release install of that add-on with a newer version
(see the host's `addon-download/README.md`).

## Community registry and retained owners

The existing host Settings page composes `ExtensionsSection` through this feature's public
entry. Browsing reads public metadata without sending the selected host, account, project
or credentials. A saved host is still required by the existing page; browsing adds no host
RPC or permission. Keep this directory separate from executable host plugins.

The source contract is the [public registry validator at
3e442888eecde7b4e38e267a4bc871eeefba4a16](https://github.com/AmbleCode/extensions/blob/3e442888eecde7b4e38e267a4bc871eeefba4a16/scripts/validate.mjs)
and its [contribution guide](https://github.com/AmbleCode/extensions/blob/3e442888eecde7b4e38e267a4bc871eeefba4a16/CONTRIBUTING.md).
The checked public feed on September 12, 2026 was schema 1, revision 1, with no listings.
Fictional examples exist only in test fixtures. Do not use the older extension execution
design's illustrative JSON as the registry schema.

The fixed raw GitHub endpoint serves `text/plain`; the client deliberately accepts that
and `application/json`. It bounds streaming bodies to the registry's 256 KiB limit and
requests to ten seconds, omits credentials, rejects redirects and other response URLs,
and validates the complete schema before exposing data. Native uses Expo streaming fetch.
Each mounted client retains its last accepted revision in memory, rejects rollback and
changed content at the same revision, deduplicates requests and caches successful refreshes
for thirty seconds. Failed refreshes permit an immediate explicit retry. Unmount aborts
work and discards the cache; nothing persists across application restart.
Every terminal response path also aborts the request signal. Expo's reader cancellation
alone does not reliably stop its native HTTP request, especially before streaming starts.
Keep that abort after removal of the feature's diagnostic abort listener so an invalid
registry retains its validation code. Link action state belongs to its exact URL; a refreshed
document path retires any old pending operation and its completion message.

Search and platform filters show curated and community entries. Community details show the author's license,
declared access and exact tested versions, without claiming that the selected host is
compatible or that declared privileges are enforced. Source and document links use the
listed immutable commit and the existing external opener. All document paths are relative
to the repository root, including entries inside monorepos. Screenshots are explicit pinned
links; no third-party assets or code are automatically downloaded into Amble. Withdrawn entries
disappear from discovery and any currently open detail view after refresh.

The catalog renders sibling settings sections: search and platform filters, Curated,
then Community with its registry footer (Refresh, registry link, last checked). Details
replace the list with identity, Compatibility, Declared access, Source and documents and
Screenshots sections; the registry footer stays reachable so a refresh can retire a
withdrawn detail. `identity.tsx` owns the decorative mark: listings have no icon field
and Amble downloads no third-party assets, so a listing shows its name's first character.
Every curated extension uses `CuratedExtensionCard` for a consistent identity header,
separated status/actions area and local-access note; product-specific artwork and lifecycle
controls remain supplied by each extension. Community listings retain their review-only
presentation and do not use this curated download card. `teams-icon.tsx` draws the original
Amble Teams ensemble mark as a small theme-colored SVG, with coordinated agents around an
accented assignment/review point.
An unavailable registry is named once by its notice, not repeated as an empty state. See
the [Extensions UI record](../../../../../../docs/implementation/extensions-ui-20261003.md)
for the 2026-10-03 redesign's retention map and evidence.

Community installation stays unavailable. VSCodium is the first curated downloadable
Extension, composed by `vscodium.tsx` through an optional local desktop bridge. Its fixed
official artifact catalog, native confirmation, folder chooser and lifecycle belong to
desktop `features/app-development/vscodium/index.ts` (ADR-0048). The public feed cannot choose executable
sources. The IDE opens in its own isolated desktop window; agents and previews keep
their lifecycles. Hidden Settings panels pause IDE status polling. Older desktops and
non-desktop clients retain accurate catalog and download guidance. The curated card
bundles VSCodium's official stable logo as a local PNG; its pinned source and retained
license live in `assets/`. Component browser tests render that image, while SVG
chevrons remain stubbed; the app-route check verifies that the PNG loads at desktop
and compact widths.

Community browsing adds no execution, host grants, automatic updates, plugin loader or
credential storage. Public metadata failures use the
existing `MARKETPLACE_CATALOG_INVALID` / `MARKETPLACE_CATALOG_UNAVAILABLE` diagnostics;
raw response bodies and opening errors are never displayed.

Focused schema/client/component checks cover 52 cases: malformed and executable metadata,
path/URL bounds, exact commit links, withdrawal, anonymous fetch, MIME/origin/redirect/body
denial, native request abort, deadline/disposal, rollback, retained listings, filtering,
detail actions, changed document URLs and retry. The 30 unchanged parser cases retain their
passing evidence; the 22 client/component cases were rerun after review repairs. Independent
source review accepted the schema, network cleanup, URL ownership and host boundary.
Two Chromium cases cover list/detail layouts at 390/1024px in both product palettes with
44px actions, no horizontal overflow and disabled installation. Screenshots are under the
app's `.vitest-screenshots/extensions-*.png`. Scoped lint passes. The integration owner records
app-wide type and repository checks against the combined source.

On September 12, the connected Samsung SM-A505G (Android 11) loaded the live empty
registry, selected the Android filter and refreshed its checked timestamp. It used the
existing foundation debug installation with current Metro JavaScript. This verifies
that development-client flow only; populated native details, new native packages and
packaged desktop browsing still need their own acceptance. See the
[integration record](../../../../../../../docs/releases/non-apple-integration-2026-09-12.md)
for device evidence and verification limits.

## Selective media intake - October 28, 2026

The catalogue additionally lists the optional Video editor source package, its
agent operations, and validated recorded-demo support inside the existing setup
disclosure. No demo recording is bundled yet, so no demo is invented. Existing
unified Plugins, legacy Extensions routes, Marketplace browsing, downloads,
VSCodium/Teams lifecycle, search, filters and hidden-panel owners are retained.
See docs/implementation/v0110-media-intake-20261028.md for exact selection and
pending verification. The package download is now published; installed acceptance
is still not claimed. See the release download section below.

## Video editor release download - November 1, 2026

The optional Video editor add-on (`extensions/video-editor`, `0.1.0`, MIT) is now
downloadable. Its `releaseTag` is `video-editor-v0.1.0`; that stable release carries
`video-editor-0.1.0.zip` and `SHA256SUMS-video-editor.txt`, so the detail shows
**Download extension** and **Verify checksum**. The release is not Latest and the
Amble release/installer links are unchanged. Installing and enabling still happen in
Settings > Plugins on the selected computer, and downloading executes no code.
Installed-build, editing and export acceptance remain pending. See the
[release download record](../../../../../../docs/implementation/video-editor-release-download-20261101.md).

## All first-party downloads - November 1, 2026

Every non-held first-party product now declares a `releaseTag` whose stable
release carries its exact ZIP and `SHA256SUMS-<id>.txt`: Amble Teams, Amble Context,
Terminal Appearance, Git Insights, GitHub panel, MLflow Experiments, marimo
Notebooks, Offline Dictation, Video editor and Amble Design. The detail
therefore offers **Download extension** and **Verify checksum**. The releases are
not Latest, so installer and update links stay on the Amble release.

MLflow, marimo and Offline Dictation needed their package legal copies resynced to
the current owners with `scripts/sync-legal-copies.mjs`; the delivery gate had
rejected the stale bytes. `research-perspective` remains held with no download
because its bundled WASM/Protobuf notices and bindings are still unqualified.

See the
[batch record](../../../../../../docs/implementation/first-party-addon-downloads-20261101.md).

## One-click install (2026-11-02)

When the selected computer advertises `pluginAddonDownload` and reports the add-on as
not installed, the detail's primary action is **Install and turn on**. The computer
downloads the published ZIP, checks it against the release's checksum file, extracts it
into its own permanent `addons` folder, installs it through the ordinary directory
install and enables it, so nobody downloads from GitHub by hand. The host owns every
check; the client only names the exact asset (`use-addon-install.ts`, server feature
`addon-download`). **Download ZIP only**, **Verify checksum** and the manual steps under
**Install it yourself** remain, and an older, offline or unreadable computer keeps the
previous **Download extension** path. Failure text comes from the host and **Try again**
re-sends the request; nothing is installed unless every check passes.

The detail leads with one card (identity, install state, the next action), then Demo,
What agents can do, Requirements, **Get started** (the catalogue steps after the leading
manual-install steps, counted by `manualSteps`, default 1) and the collapsed manual steps.
The trusted-code notice stays under Requirements.

## Retired entries - November 5, 2026

MLflow Experiments was also retired on the same date (see the retirement record).
Amble Context, Git Insights, Perspective Data Explorer and Offline Dictation are no
longer catalogued: built-in Connections, Git History/Blame/Compare, CSV preview and
local speech already cover them. Their catalogue entries, icons and delivery
packaging are removed; their source folders stay. The sections above describe the
catalogue as it was when each was written. `status: "held"` support remains in the
code although no product is held now. See the
[retirement record](../../../../../../docs/implementation/catalog-retirements-20261105.md).
