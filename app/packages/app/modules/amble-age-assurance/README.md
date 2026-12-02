# Amble Apple age-assurance module

Source integration recorded October 13, 2026. This local Expo module is mandatory
in every public/App Review iOS/iPadOS binary. Runtime eligibility comes from Apple;
unregulated accounts return `not-required` before any age-sharing request.

## Native surface

`expo-module.config.json` registers `AmbleAgeAssuranceModule` for Apple autolinking.
`ios/AmbleAgeAssurance.podspec` uses ExpoModulesCore, Swift 5.9 and an iOS 15.1
deployment target; DeclaredAgeRange, PermissionKit and StoreKit are weak frameworks.
Build against SDK 26.5 or later: regulatory-feature/adult acknowledgement APIs
start at 26.4, and this source also references the 26.5 confirmed age declaration.
Weak linking plus runtime availability checks keeps the older-OS launch path;
it does not make older SDK headers sufficient.

The Expo name is `AmbleAgeAssurance`. `checkBackgroundAccess()` asks only whether the
account is subject to the age rules, for work that runs while no screen is in front (the
watch status refresh). It shows nothing and saves nothing; an eligible account or any error
returns `unavailable`. `checkAccess()` and `requestConsent()` return
only `{ status }`; `onAgeAssuranceChanged` signals that the renderer must recheck.
`AmbleAgeAssuranceEngine` owns foreground observation, response/check tasks, an input
blocking window, local question persistence and cleanup on module destruction.

Passive input blocking now shows Amble's startup symbol instead of “Checking
access”. The pod's `AmbleAgeAssuranceResources` bundle includes an exact copy of
the existing branding PNG. It uses system background/label colors and a readable
accessibility name. This changes presentation only; current account/region,
consent and revocation checks keep their authority. Fresh CocoaPods resolution,
Mac compilation and installed-device appearance remain required for this resource.

## Eligibility and consent

- Below iOS/iPadOS 26.2, return `unsupported-os`. On supported systems, check
  `isEligibleForAgeFeatures` first. A false result skips age-sharing and consent.
- Validate the bundled schema, regional enforcement and display-release binding.
  On 26.4+, read `requiredRegulatoryFeatures`; on 26.2/26.3, retain the eligibility
  and minor-band parental-consent path. Missing authority or ambiguous age data
  remains unavailable.
- Use a verified `AppTransaction` and its original native build to find applicable
  later changes in policy order. Apple's Sandbox original version is `1.0`;
  production iOS values are `CFBundleVersion`, not display SemVer.
- Persist a significant-update PermissionKit question before asking. Pending or
  denied requests do not admit access. Approve only the saved question's matching
  ID/topic description with `.approval`.
- A pending adult update requires a confirmed age declaration. Unverified adults
  remain blocked as `verification-required` and receive an Apple account
  verification/retry instruction. Use Apple's `showSignificantUpdateAcknowledgment`
  for required adult review; the method is guarded at iOS/iPadOS 26.4. Re-evaluate
  after handling each update. Declaration checks use `.confirmed` on 26.5+ and
  the checked payment/ID/other-method declaration cases on older supported systems.

Local UserDefaults keys contain a SHA-256 app-transaction identity hash, update ID
and introduced-build/description hash, with question/approved/denied state. Exact
birthdates and age ranges are neither stored nor passed to JavaScript. This
integration adds no Amble backend upload or
server revocation receiver. Apple documents OS launch prevention on revoked consent;
its `RESCIND_CONSENT` server notification requires a separate backend owner.

## Candidate verification

Require real Mac SDK compilation, resolved autolinking/CocoaPods inventory,
capability-enabled profiles and signed entitlement/policy/weak-link/module readback
on a fresh frozen candidate. Test Apple Sandbox and physical iPhone/iPad eligibility,
approval/denial/pending, process/account changes, adult verification/review, native
preview gating, older-OS launch and OS revocation. Keep production first-download
acceptance separate from Sandbox `1.0`.

`scripts/verify-foundation-ios-native-graph.mjs` requires this pod in resolved locks,
the generated target and Release linker flags. The ordinary iOS payload audit
requires SDK 26.5+, exact embedded policy/build identity, the signed entitlement,
DeclaredAgeRange/PermissionKit weak-load commands, compiled module and bundled
renderer bridge. Missing or unavailable evidence fails the gate. The release
test owner is `scripts/apple-age-assurance.test.mjs` within `pnpm test:apple-release`;
fixture passes do not replace actual Mac and signed-artifact inspection.

See the [implementation and retention record](../../../../../docs/implementation/apple-age-assurance-20261013.md)
and [App feature owner](../../src/features/account-billing/age-assurance/README.md). Frozen build
`18000055` has no integration; source fixtures do not qualify a shipped native module.
