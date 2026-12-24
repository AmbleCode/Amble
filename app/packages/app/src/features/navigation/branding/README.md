# Amble branding

## Current artwork — November 7, 2026

The owner selected **06 / Ribbon At**: the silver rounded-square @ mark in
`docs/design/amble-logo-concepts-20261106/06-ribbon-at.png`. The generated transparent
extraction and exact prompt live in `apps/marketing/assets/brand/` as
`amble-ribbon-silver-source.png` and `amble-ribbon-silver.prompt.md`.
The latest November 7 owner request limits flat white to desktop taskbar/dock
icons and the native mobile app's launcher/adaptive/store icons. The shared app
logo, native and in-app splash screens, Apple age-check symbol, browser/PWA and
marketing artwork keep the silver finish.
`node scripts/build-amble-brand-assets.mjs` owns both outputs, using the exact same
approved silhouette. White is applied after resampling to avoid gray edge rounding.
The standalone `amble-ribbon-white.png` and `amble-ribbon-black.png` exports remain
available but do not replace shared in-app artwork. Compatibility filenames,
historical captures and upstream reference-website assets are preserved.

`logo.tsx` keeps the silver shading on dark surfaces, uses legible graphite silver
on light surfaces and retains explicit color overrides. All existing logo
consumers and the upstream compatibility export use this owner.
`startup-mark.tsx` replaces the amble strings with one alpha-clipped silver sweep:
1.2 seconds across the mark, then 2.4 seconds at rest. Native and web use the same
symbol and animation owner. Reduced motion shows the complete static mark;
background/hidden states pause the loop, and unmount disposes animation and
listeners. Bootstrap readiness and error/recovery actions never wait for motion.
The native OS splash stays static until the application mounts.

Desktop development stamps use cache version v5 to discard cached silver artwork.
Running/attention favicon badges and the white Android notification mask retain
their existing semantics. Source assets require rebuilt native/desktop packages
for installed launcher/splash changes; this is not release or device acceptance.

See `docs/implementation/launcher-only-branding-20261107.md` at the repository root
for current scope and validation. The earlier November 7 monochrome record is
superseded; the November 6 record retains startup behavior and environment limits.

## Historical artwork and validation

The records below describe earlier decisions and their exact historical inputs;
the November 6 artwork and startup motion above supersede the old amble treatment.

The current product artwork is the white amble on black in
`apps/marketing/assets/brand/amble-icon-black-white.png`. The old line-art mark is no
longer used by the foundation or the legacy desktop loading screen.

Run `node scripts/build-amble-brand-assets.mjs` from the repository root to reproduce
launcher PNG/ICO/ICNS files, Linux sizes, Android adaptive/notification/splash images,
PWA icons and status favicons. It packages the existing artwork; it does not generate a
new design. The transparent symbol preserves the approved artwork's luminance as alpha.
Native splash uses black in both themes so the white artwork remains visible.

Desktop launcher assets use the owner-supplied rounded artwork in
`apps/marketing/assets/brand/amble-studio-icon-rounded.png` (2026-10-03). The generator
preserves its transparent corners, rim and symbol in PNG, Windows ICO, macOS ICNS
and Linux sizes. The full-size desktop PNGs are exact copies of the supplied image.
Development icon stamps use a new cache version so existing square stamps regenerate.
Mobile and installed-web-app icons keep their platform-owned masking inputs.

The 2026-10-03 update passed validation of all 19 PNG/ICO/ICNS representations,
12 branding checks, 10 development-stamp tests and desktop types. Asset checks and
light/dark previews are in `output/rounded-icon-20261003/`. The repository gate
stopped at 11 unrelated marketing video formatting failures. The notice audit
also reports an unrelated missing `packages/app/src/plugins/sidebar-items.tsx`.
Installed launcher appearance requires a rebuilt app; this record covers source
assets, not a release.

`logo.tsx` owns the theme-tinted visible symbol and public asset URI. `startup-mark.tsx`
owns the shared web/native startup animation: all three strings use the same solid
silver from the existing zinc palette (500 in light themes, 300 in dark themes).
Owner clarification 2026-10-26 supersedes the traffic-light colors; see
`docs/implementation/silver-amble-strings-20261026.md` at the repository root.
A 420 ms entrance softly fades and scales
the complete mark into place, then each string visibly pulls and rings in order,
360 ms apart. The 4.2-second cycle includes 2.7 seconds of stillness after the last
string settles; the entrance plays only once. The approved frame stays still after
the entrance. The playable spans align to the raster symbol; only
those spans are redrawn, with rounded endpoints and instance-local gradient IDs.
Both entrance and Reanimated loop cancel on unmount; reduced-motion users see the
fully visible mark and static silver strings immediately. The splash shows only
the larger app icon, with no visible wordmark, as
requested by the owner. The image retains its accessible name. Startup readiness
and error handling do not depend on animation completion.
The native OS launch image remains static until the React application mounts.
The upstream logo component is a compatibility export to this owner. Status favicons
retain running/attention indicators.

### Mobile splash visibility (2026-10-22)

Startup strings retain a minimum four logical pixels of thickness as the mark
shrinks, including the 96px checking mark and 144px mobile splash. The frame and
string spacing retain the approved artwork. The 2026-10-26 silver palette retains
at least 3:1 contrast for every string against the default light/dark background.
The entrance, pluck order, quiet pause, reduced motion,
disposal, immediate startup completion and error actions retain their owners.
See `docs/implementation/mobile-splash-strings-20261022.md` at the repository root
for verification and the separate physical-device acceptance limit.

The silver-only update (2026-10-26) passes 13 focused unit checks and 12 startup
browser checks, including native Stop props, contrast, minimum width and retained
motion/readiness/error behavior. Six light/dark loading captures at 320px, 390px
and 1280px are registered in the UI scrapbook. Native splash/symbol pixel audits
found no colored strings, so no raster assets changed. Scoped source lint/format
pass; the isolated Desktop type attempt is blocked by generated server declarations.
The silver implementation record retains all runner and device-evidence limits.

### Startup refinement validation (2026-10-04)

| Existing behavior                                          | Retained owner and evidence                                                                                                                            |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Amble silhouette, themed frame and three colored strings   | Original raster artwork and `logo.tsx`; actual SVG gradients inspected in light/dark browser captures at 320 and 1280 pixels                           |
| Animated strings and reduced motion                        | `startup-mark.tsx`; two unit tests cover gradient references, static geometry and cleanup; browser test observes real path movement with stable colors |
| Startup readiness                                          | Existing bootstrap owner; splash has no minimum duration or completion callback; browser test replaces it immediately while animating                  |
| Startup error, logs, Copy logs, issue/help links and Retry | Existing `startup-splash-screen.tsx` error branch; browser test verifies diagnostics and Retry; action handlers unchanged                              |
| OS launch artwork and installed launcher icons             | Existing asset generation and platform configuration; unchanged                                                                                        |

All eight focused unit/browser tests and desktop types pass after the owner's
traffic-light and icon-only refinements. The browser checks verify no visible text
on the normal splash. Scoped lint/format passed the initial refinement.
Browser evidence is in `output/startup-mark-20261004/` at the repository root.
App types passed the initial refinement; the latest check reports unrelated
width/zoom errors in the concurrently edited spreadsheet preview `viewer.tsx`.
The latest repository `pnpm verify` gate stops at 15 existing
formatting failures in marketing, the upstream manifest and cost-analysis outputs.
This is source and browser evidence; installed Electron and physical-phone startup
appearance have not been verified for this change.

### Startup motion refinement (2026-10-08)

The shared native/web owner retains the existing artwork and colors and now adds
the brief entrance, clearer pull/release and longer quiet pause described above.
Chromium checks observe real frame opacity, scale, string order and stillness,
plus immediate departure during entrance or playing, reduced-motion presentation
at desktop/compact light/dark sizes, and existing error diagnostics/Retry. The
retention map, attempt history and installed-device limits are recorded in
`docs/implementation/startup-motion-20261008.md` at the repository root.

Product welcome, installed-web-app names, support issue/changelog links and CLI/browser
agent-tool copy use Amble. `index.ts` exports public product destinations: issues go to
`AmbleCode/amble-releases/issues/new`, and What's new and release links go to that
repository's Releases page. Community uses the same Amble Discord invite as the website.
The upstream sponsor link and documentation shortcuts have been removed from the app;
no public Amble documentation replacement is configured.

`AMBLE_DONATION_URL` is the public Stripe donation destination shared with the marketing
site. The shared `CommunityLinks` renders it as a Donate action only in the Electron
desktop build; mobile-native builds omit it because the app stores forbid an external
donation link. Releases and Community stay available on every platform, opened through
the platform external-browser opener. Keep the destination aligned with the marketing
donation configuration when changing payment links.
Package names, protocols, storage keys, network endpoints, upstream reference website,
examples, documentation and license/provenance notices are not product rebranding targets.
The host picker labels relay transport "Encrypted relay" rather than displaying its provider's
hostname. Direct addresses remain visible. Project configuration and plugin manifest copy use
product-neutral labels; compatibility filenames and actual relay endpoints remain unchanged.

Amble has one version identity. `packages/app/amble-version.json`, `packages/desktop/package.json`
and the desktop entry in `app/package-lock.json` must carry the same value;
`node scripts/bump-foundation-version.mjs <x.y.z>` writes all three and `--check` fails
otherwise. Expo applies the release file as the native display version. On desktop the app
reports the installed package version that Electron returns, which is also what the bundled
daemon reports, so About, Help, the release-notes badge and a paired client always agree
even when a build's renderer export is stale. Host version diagnostics intentionally report
the actual host version. Native build counters remain derived from the foundation version so
correcting the product version does not downgrade installed builds. Increment those counters
for new native releases.

Desktop and mobile display identity is **Amble** (`Amble Debug` for development
builds). Installer, bundle and helper product names are `Amble` since the 2026-10-27
rename (`docs/implementation/product-name-amble-20261027.md`); they are display only.
`app.setName` keeps `Amble Studio` as the storage identity. The desktop identity adapter retains the
`Amble Foundation` profile-directory alias, including worktree suffixes, so changing
the displayed name preserves existing settings, credentials, cookies and drafts.
Explicit test app-name and profile overrides retain their existing behavior.
Electron executable names, application IDs, artifact filenames, protocol descriptors,
mobile package IDs and both `amble`/`amble-foundation` schemes remain compatibility
identifiers. Do not derive a new storage path from the display name.

The 2026-09-09 display/copy slice passes 78 focused identity, locale, packaging,
publishing, updater and pairing/discovery tests; two platform-specific packaging tests skip on
Windows. App/desktop types, scoped lint/format and the architecture gate pass.
This is configuration and component evidence. Installed display/profile smoke and
native display regeneration are queued with the runtime owner; production packaging
and device display acceptance remain open.

Validation on 2026-09-08:

- `node scripts/verify-amble-icon-assets.mjs`: current artwork, Windows icon entries,
  macOS container, transparent native splash and installed-web-app identity pass.
- `node scripts/verify-amble-live-branding.mjs`: exported welcome image and rainbow
  loading strings use the current symbol; asset fetch and no-page-error checks pass.
  This machine uses `AMBLE_TEST_CHROMIUM_PATH` pointing to installed Microsoft Edge.
  Screenshot: `output/branding/welcome.png`.
- The 2026-09-09 animation update passes lifecycle/reduced-motion component tests,
  app/desktop types and architecture checks. The live localhost browser verifier
  checks the three colored paths and overlay alignment and captures
  `output/branding/startup-strings.png`. Physical Android animation verification
  remains pending.
- App types, targeted lint, architecture, renderer and server/CLI builds pass.
  Browser-tool copy checks pass (28); CLI unit checks pass (288).

Native assets require a fresh Expo development build; existing installed APKs retain
embedded old assets. Packaged Windows/macOS/Linux launcher display and physical native
splash/notification rendering still need platform verification. No phone readiness,
signing, deployment or distribution acceptance is claimed.

## Amble visual language

`AMBLE_WEBSITE_URL` is the marketing canonical `https://www.lyrestudio.net/`.
Product sharing and Copy link use it through this feature's public entry.
Release-download, issue-report and Android rating destinations retain their owners.

The built-in dark theme in `src/styles/theme.ts` uses neutral charcoal surfaces,
subtle panel borders and a restrained blue action accent, following the owner's
legacy Amble reference. Light and pure-black themes share the blue accent; alternate
and plugin themes, saved theme IDs, font settings and interface scaling remain available.
Semantic status and diff colors retain their existing meanings.

`components/left-sidebar.tsx` composes the existing symbol and Amble wordmark above
navigation and labels the project/workspace collection Your library. It retains the
existing list, filters, grouping, ordering, menus, host picker and footer handlers.
Selected navigation has a persistent edge marker and accessible selection state.
The add-project action has a quiet dashed outline, echoing the legacy library.
No route, workspace state, permission or panel lifecycle changes belong to this styling.

Palette tests check WCAG AA contrast for primary/muted navigation and action text in
both default modes. The existing Studio Electron regression remains the functional
check for file navigation, live guest input, hot reload and draft preservation.

Run `node scripts/verify-amble-studio-layout.mjs --appearance` after the Electron
export to capture both modes and check retained navigation and draft state across a
theme change. The 2026-09-08 run passed; screenshots are in `output/studio-layout/`
(`studio-expanded.png`, `amble-dark.png`, `amble-dark-code.png`). App/desktop types,
focused lint, architecture and 13 palette/sidebar tests pass. The full repository
verification gate remains blocked by 22 unrelated formatting failures.
