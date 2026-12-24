# Publish

Computer > Permissions owns the separate Publish rule. It defaults to Owner;
an owner or verified same-account connection can allow Developer publishing for
approved projects. The host enforces the rule for setup, credential writes,
commands and outgoing results; the renderer retires the sheet when authority is
withdrawn. Host-wide installation and CLI login remain owner actions. Previous
hosts retain their existing `daemon.manage` publishing authority. These rules
govern Amble APIs; trusted Developer code execution retains its existing disclosure.
Connections without publishing permission render neither the Publish entry nor
the sheet, including direct mounts and live permission withdrawal.

## Web accounts (v0.1.7)

Web setup on capable hosts starts with installing the official CLI, signing in
and choosing a destination project. Vercel, Netlify and Railway reuse their
host-local CLI account for later explicit deployments. Browser authorization
opens on the publishing computer; its interactive project picker appears through
the existing terminal surface. Setup never deploys. Replit retains its guided
workspace publishing path and an Open Replit action.

`web-connection-model.ts` owns the setup RPC, scoped status polling and late-reply
invalidation. `use-web-connection.ts` is its mechanical React adapter. Hidden
panels stop polling and terminal presentation; closing the sheet does not repeat
login. The host owns cancellation, expiry and permission revocation. Legacy token
setup remains under Advanced and retains its original presentation on old hosts.
Token drafts remain with their provider. Existing review and unknown-result guards
still govern deployment. See the
[implementation record](../../../../../../../docs/implementation/web-cli-publishing-20261004.md).

Publish is a review-first sheet for the current workspace. After the workspace mounts,
the app checks static host/project settings in the background once for that connection
and source selection. Opening the sheet immediately shows any prepared setup and
checks the full configuration in the background. Later openings retain the last
setup while checking for changes, with an Updating setup status. Only a cold check
without prior results uses the loading skeleton. Review and publishing wait for
the fresh check; last-known results cannot authorize a release. Equivalent pending
checks share one request, including a close/reopen while the check is running.
The default mobile source is the current workspace;
the selected publish source and branch are saved on this client for each host and
project. Other choices are remembered for this client session. No upload starts
until Publish.

Hosts advertising `storePublishStaticInspection` inspect static configuration in
the background. Opening Publish or Release tools no longer reads executable Expo
configuration automatically. The host reports `projectCodeConsent`; when the
project has `app.config.js` or `app.config.ts`, the client asks once and sends the
reviewed content hash through `publish.store.project_code.consent.request`. The
host stores the Owner's decision and refuses `allowProjectCode` without a matching
grant (`STORE_PROJECT_CODE_CONSENT_REQUIRED`). A changed config file asks again.
Visible refresh, reconnect and relevant input changes repeat the check; renders and
draft edits do not. Hidden prefetch or refresh never evaluates project
configuration. Hosts without `storePublishConfigConsent` keep their previous
visible-opening behavior, because they cannot enforce the gate. Confirmed
publishing and tool execution retain their existing review and authority.

Choosing a different destination is presentation, not a new inspection. Leaving
Mobile for another page and coming back keeps the last checked setup on screen
while a fresh check runs behind it, so the store page does not drop back to the
loading skeleton. On hosts advertising `storePublishWeb`, the web provider
inspection starts with the open sheet rather than with the first selection of Web;
re-selecting Web reuses those rows until the panel's own refresh or a new computer.

## What the user needs

- **Android:** an app ID, store credential, upload tool, Android build tools and
  release signing. The host detects existing configuration and supplies the missing
  requirements. Native project generation and configured version increments stay
  with the existing host planner. Missing app ID and JSON key can be saved inline;
  invalid input is explained before the save request. Tool installation remains an
  explicit action using only the host-advertised recipe.
- **iOS:** a Mac with Xcode, the App Store Connect key and fastlane. On a Mac the host
  builds the App Store `.ipa` with fastlane `build_app` and automatic signing, then uploads
  it with `deliver`. On a non-Mac host the sheet explains that a Mac is required. The same
  setup checklist as Android appears; individual iOS actions remain in Release tools.
- **Desktop:** the project's electron-builder configuration and its destination
  credentials. On hosts advertising `storePublishDesktopOptions`, the review also chooses
  build targets (macOS requires a Mac host), signing and notarization or a skip for
  testing, and upload or installers-only. The review names the destination provider the
  project declares; when the readable config declares none, upload is disabled and the
  default is installers-only (an unreadable config is not judged here — the host decides at
  run time). A skip-signing build shows an **Unsigned** marker, and the acknowledgment names
  whether the installers are unsigned or the host found no signing credentials. The existing
  host command builds **and uploads** using that config when the upload destination is kept.
  An Owner can instead mark saved scripts for Desktop (a project's `desktop.scripts`
  suggests which), including monorepo preparation and local Linux builders. The Desktop panel composes the existing confirmed script flow;
  it shows the command and uses its own source, targets, signing and destination.
  A successful process is labeled **Desktop command completed**, with output and
  availability still requiring verification. Commands remain under Custom for
  older peers. Electron Builder controls are unchanged when no command workflow
  is declared. [Configuration and examples](../../../../../../docs/releases/project-desktop-commands.md).
- **Web:** a supported host (Vercel, Netlify, Railway, Replit, Cloudflare, Fly.io, Surge).
  The last three take their destination from a project file and have no link step. The host detects the
  project's configuration, the provider CLI and a saved token, and lists the remaining
  steps. The CLI can be installed with a one-tap recipe, and a pasted token is stored under
  `.amble/store/`. Replit stays guided because it has no deploy CLI.
- **Local:** a named built app on the selected computer, available to Owner
  connections, or explicitly permitted Developer connections, when the host advertises
  `localPublish` and the workspace is registered and approved for that connection.
  Both Simplified and Full add Local after the existing destinations through
  the **Publish** tab in the Explorer sidebar. It uses the current workspace files;
  the existing branch/store source controls keep their own publishing owner.
- **Custom:** a publish script an Owner saved on that computer. Owners create, edit and
  delete them here (`owner-scripts-panel.tsx`); project files appear as suggestions that
  cannot run until added. The same page holds the Android version step. The command is
  visible because it defines the destination and effects; Amble does not infer a public URL
  or visibility from arbitrary code. Older hosts keep listing project declarations and the
  page says to update the computer. See
  [ADR-0324](../../../../../../docs/adr/0324-owner-created-publish-scripts-and-more-web-providers.md).

Dokploy self-hosting is hidden from Publish in this version, including Developer mode.
The `features/deployment-target` code and saved host configuration remain dormant; a host
advertising only Dokploy does not create a Publish entry. Mobile, Desktop, Web and Custom
retain their existing entry points and drafts.

Only missing mobile requirements appear in setup. fastlane is always first when
it needs setup for iOS or Android; other requirements retain the host's order.
Build-source choices appear
directly when the host reports a connected GitHub repository with multiple branches.
Other projects use the current workspace; a saved branch choice is cleared and
rechecked if branch selection becomes unavailable. There is no advanced-settings
or technical-details disclosure. Branch releases retain the host's branch list
and dirty-tree refusal. Release tools retain their parameter,
credential, screenshot-scaffold and irreversible-action safeguards.

## Release tools outcomes

Each action carries its own outcome, not one page-level line, so a result stays with
the action that produced it when the group changes. A completed run, a failed run and a
lost response are three different states: a lost response is reported as unknown and
Run is withheld until **I checked the destination — re-check** clears it, because the
command may still have reached the store. A failure shows Amble's own copy
(`toolFailureMessage`), never process stderr. Fixed host-authored `nextStep` guidance is used
only for missing-input and not-ready diagnostics. Optional diagnostic codes remain visible.

A read-only action's answer is the point of running it, so the host's `value` renders
under the message in a monospace line. The sheet never renders raw process output.

An action whose `unmet` line is present is marked **Not ready** and names the step that
fixes it (the store key, the signed bundle, the certificates repository). Its Run,
parameters and options are not shown until that is fixed and checked again; the notice
carries one button, **Open Setup** (back to Publish setup) when setup resolves it and
**Check again** otherwise. Several actions waiting for the same thing share one notice.
The host repeats its checks before execution. The line is
absent, not green, when the host reported no readiness, so an older host never looks
ready. Saving a signing credential re-reads the catalog so the requirement clears.

## State and recovery

`publish-model.ts` is the plain TypeScript mobile form model; `use-store-publish.ts`
adapts the host client and subscribes React. `saved-source.ts` persists only the
source choice and branch name in client storage, scoped to host and project. The
sheet is scoped to host/project
identity and retained across close/reopen. It preserves input drafts through guide
navigation, rechecks and failures. Pasted keys stay in memory until saved and are
never included in the remembered preferences; successful saves clear them.
`WorkspaceScreenContent` composes the sheet above the desktop/compact header swap, so
resizing preserves the owner while each layout keeps its single **Publish** tab
entry on desktop and phone. Simplified and Full use the same sheet and
host-supported destinations, including local publishing. Source radio
controls stay mounted during reinspection to preserve keyboard focus; the current model's
inspection still governs readiness and submission.

The model serializes mutations, rejects repeated Publish calls synchronously, and
ignores superseded inspections. Mobile, desktop, web and custom operations distinguish
confirmed failure from an unknown result after a lost response. Recovery from an
unknown result requires checking the destination/computer before another attempt.
Closing the sheet does not cancel a host operation. An application reload cannot
recover a host job: the existing protocol supplies no job-status/reconnection API.

## Local build ownership

The retained Local panel composes `features/store-publishing/local-publish/index.tsx`; it does not
send store publishing commands. Drafts are scoped to computer/workspace, and hidden
panels pause their polling. The host stores approved structured commands and checks
output before promotion. Website files use static serving, a self-contained server
uses its declared production command, and Files offers checked package downloads.
Suggestions fill a draft; they do not execute configuration or promise readiness.

Manual builds are the default. An explicit interval is 5–10,080 minutes of awake
host time. Stop disconnects viewers, aborts a build and pauses automatic builds.
Start serves the retained build; **Resume automatic builds** explicitly saves the
interval again. A failed candidate keeps the current running app available. History
contains successful selectable releases; Latest build is the single latest attempt.
Lost management replies require inspecting/reviewing current state, without replay.

Open and Share use the exact published target through existing authenticated preview
owners. Downloads are a separate default-off team permission, with bounded verified
transfers and supported device saving; they do not install native apps. The computer
must remain online. This is local serving, not a public website. Source/browser and
physical or installed acceptance are separate, as recorded in the
[implementation record](../../../../../../docs/implementation/local-build-publishing-20261001.md).

Step 2 reviews readiness and source; Continue opens step 3, implemented by
`release-review.tsx`. Android offers Internal, Closed (alpha), Open (beta), and
Production tracks, with Save as draft or Submit release. Internal draft remains
the default. Production submission requires explicit acknowledgment and targets
the full configured audience; staged percentages and custom track names are not
configured here. The review displays host-reported identity/current version,
version-bump behavior, source and release effect. Unknown build-time metadata is
labeled honestly. Store listing, screenshots and audience configuration stay in
Play Console. Google review and managed publishing still govern availability.

Android success uses the confirmed destination, and a missing or mismatched echo
for a nondefault release becomes an unknown-result state. The primary next action
opens Google Play Console. Returning
users can publish another update without repeating setup. Desktop/custom success
reports command completion; web success reports the URL the provider CLI printed,
which the host does not verify. Progress
uses the real pending operation rather than fabricated upload percentages/stages.

## Round 3 presentation

The sheet header names the project and selected computer so the scope is clear before any task. The
desktop card is wider for the review/tools content; compact store and source cards use tighter
padding and smaller glyphs so the destination selector does not dominate a phone screen. Store and
source choices are real radios in named `radiogroup`s: the selected option is the only tab stop,
`aria-checked` carries state, and the arrow keys plus Home/End move the selection and the DOM focus
(`radio-keyboard.ts`), not only the pointer. Release tools keeps its existing `GROUP_ORDER` groups,
now shown as wrapping, keyboard-navigable tabs above one group's content so the page does not read as a wall of
controls; every group stays one click away and its actions, parameters, option fields, scaffolds and
irreversible upload confirmation are unchanged. The existing effect-named actions (Upload draft,
Submit release, Submit production release, Upload build) are unchanged.

Web hosting presents each provider as a radio row. Its readiness badge is derived from the host's
reported `configured`, `cliInstalled`, `tokenSaved`, `linked` and `canDeploy` facts, and after that
provider runs it also shows a session badge (`CLI finished`, `CLI failed`, `Unconfirmed`) from the
run's own result. The selected provider's setup card numbers each step and marks it from the same
facts; the Review card names the destination and source before the acknowledgment and Deploy. A
completed run is labeled as reported by the provider CLI and states that Amble has not verified
reachability. An empty provider list and a provider-list inspect failure render as distinct states,
not as readiness.

## Round 3 retention map

| Capability                                                         | Where it lives now                                                                                                     |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Effect-named store actions, tracks, draft-vs-submit, iOS Mac build | Unchanged `release-review.tsx` / host run                                                                              |
| Android optional `androidRelease` params and destination echo      | Unchanged; unknown echo stays an unknown result                                                                        |
| Desktop signing/notarization/upload                                | Unchanged `store-publish-toolkit.tsx` signing card and actions                                                         |
| Release tools groups, parameters, confirm, scaffolds               | Same `GROUP_ORDER` groups in a nav that reveals one group at a time                                                    |
| Web provider detect/setup/deploy/review                            | `web-release.tsx`; provider radio list + numbered setup steps + Review card                                            |
| Web provider readiness and run result                              | Per-row badge from host facts and the selected provider's session outcome                                              |
| Custom scripts                                                     | Unchanged scripts section                                                                                              |
| Self-hosted Dokploy connect, deploy and result                     | Removed (2026-11-16); host and client code deleted, wire schema and saved targets kept                                 |
| Dokploy destination confirmation                                   | Removed with the above; saved targets retained in host config, never read                                              |
| Setup / Review / Publish step indicator                            | Unchanged `PUBLISH_STEPS` derived from `flow.phase`                                                                    |
| Publish entry on a phone                                           | `StorePublishMenuItem` in the compact Workspace actions sheet; same sheet                                              |
| Current workspace or branch source choice                          | Same `BuildSource` radios and host branch picker; `saved-source.ts` remembers the default per client, host and project |
| Saved setup inspection                                             | Same host `inspectStoreRelease`; static prefetch after workspace mount and full configuration check when Publish opens |

## Authority and validation

Project resolution, permission admission,
credential persistence, signing checks and execution remain host-owned. The host's
`.amble/store/` credentials are the only ones used, whichever device opens the sheet.
The existing `storePublish` capability gates store entry, and `storePublishWeb` allows a
Web-only host to open Publish; a host advertising neither has no Publish entry, and a
workspace with no project directory has none either, so the row appears only for a
route that host can complete. Release tools additionally requires
`storePublishActions`. Optional `androidRelease` inspect/run parameters, the
inspect/run destination echoes, the action response's reported `value` and the
catalog's `unmet` line are additive protocol fields; each is optional, so an older
peer parses the newer message and a newer client treats an absent field as unknown
rather than as a good result. Older hosts can
only upload legacy internal drafts. A mismatched inspection blocks publishing;
connection replacement invalidates readiness and requires another inspection.

The feature's model, component, toolkit and Chromium browser tests cover the new
flow. See `docs/implementation/publish-flow-ux-20260919.md` for the isolated source
checkpoint and its verification limits. No store upload, public deployment or
installed-device acceptance is implied by fixture tests.

## Screenshot workflow and tool recovery (2026-09-30)

Screenshots presents Prepare tests, Capture, optional Frame, then Review/use in the
store listing. Starter rows are filtered to the selected store. **Preview** shows
the full generated content and exact project-relative path; **Create file** is the
explicit write. Existing files remain present and cannot be replaced. Native tests
cannot create fake native folders: Android needs a Gradle wrapper, and iOS needs a
workspace/project. Snapfile previews include a detected workspace. The guide names
the manual Xcode UI Test target/shared scheme/helper steps and Android dependencies,
permissions, runner, debug/test APK build and authorized device requirements. iOS
screenshot upload remains an option in Upload; Android listing images use Play Console.

`release-tools-model.ts` owns per-action option/track drafts, row outcomes, signing
input and scoped inspection attempts. Its owner stays mounted through Back, sheet
close/reopen and compact layout changes. `release-tools-recovery.ts` retains only
unresolved action markers for this app session, keyed by computer/project; it holds
no credentials or option drafts. A pending response prevents acknowledgment/re-run
when switching away and back. Confirmed completion clears that guard for the exact
scope; a lost response requires checking the store/computer before explicit re-check.
An application reload still cannot recover host jobs. Failed refreshes retain the
current scope's last checked starter rows with a warning. Signing inputs and options
remain editable during reinspection; Run waits for the check. Saved signing secrets
clear from both model and rendered input.

External TestFlight groups require What to Test notes in Changelog and a confirmation
naming external distribution and possible Beta App Review. Manage tester email
invitations in App Store Connect: the previously advertised `testers` option was not
accepted by Fastlane's upload CLI. Existing drafts and wire acceptance for that field
remain; it is excluded from actionable options and submitted values.

| Existing capability                         | Current entry point / retained owner                   | Verification                                                      |
| ------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------- |
| All 14 curated actions and group navigation | Release tools tabs; same stable action IDs             | Catalog, toolkit and browser tests                                |
| Capture locales and iOS devices             | Per-action Options with inline schema/locale checks    | Model isolation/bounds tests                                      |
| Screenshot starter creation                 | Screenshots > Preview > Create file                    | Explicit confirmation, native-marker and racing-write tests       |
| Framing for either store                    | Screenshots > Frame; selected platform travels to host | Windows packaged-launcher wiring test + pinned CLI source         |
| Per-action results and unknown recovery     | Row outcome; app-session computer/project guard        | Back/reopen browser check and in-flight host/project switch tests |
| External TestFlight distribution            | Groups + Changelog > Run > Confirm upload              | Required-notes, supported-args and confirmation tests             |
| Signing repository/password save            | Code signing, host-local credential owner              | Secret clearing/serialization tests                               |
| Upload, web, desktop and custom effects     | Existing publish owners and confirmation paths         | Existing publish suite retained                                   |

Current evidence and installed/device limits are in
[Fastlane tools handoff](../../../../../../../docs/implementation/fastlane-tools-wiring-20260930.md).

## Explorer tab (2026-11-07)

Publish is also a singleton `publish` panel for the Explorer sidebar (or a main pane),
rendered by `StorePublishPanel` through `storePublishPanelRegistration`. It shows the same
pages, release review, drafts and authority checks as the sheet, inline: no dialog, and no
Done action because the tab has nothing to dismiss. A hidden tab keeps its drafts and only
prefetches static setup. `@/features/store-publishing/publish-availability` is the light permission/capability check shared by
the launcher, the Explorer tab strip and the workspace screen; the tab is hidden, not
deleted, from a layout while publishing is unavailable. The sheet (`StorePublishSheet`)
remains for native-build and local-publish entry points.
