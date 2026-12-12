# Apple regional age assurance

Source implementation recorded October 13, 2026. Every public/App Review iOS and
iPadOS build must include the native integration; the person's Apple eligibility
signal controls whether enforcement runs. This is a product access gate and does
not replace host authentication, project/device grants or App-only restrictions.

## Public entry and ownership

`index.ts` exports `AgeAssuranceGate`, `useAgeAssuranceAccess`,
`useAgeAssuranceBlocked` and `createBackgroundAgeProbe`. The optional watch companion
accepts no input while retained children are blocked, so external input cannot bypass
an Apple recheck, and it removes what it shared once a check ends in a refusal. While
the app is in the background it refreshes watch status, and sends, approves or records for
the watch, only after the background probe reports an account outside the age rules.

The app root composes the gate around
`RootProviders`, `RuntimeProviders` and `AppShell`, including both portal hosts. It leaves initial app
runtime composition blocked until `ready`, `not-required` or `unsupported-os`.
After admission it keeps the subtree mounted while hiding and blocking it during
rechecks, preserving drafts, selected work and independent task lifecycles.

The October 14 clarification removes passive checking copy and its spinner.
Checks use the existing `AmbleStartupMark` through the branding public entry, with
no recurring access popup. Native input blocking shows the same product symbol.
Required consent, verification, denied/pending and retry screens remain actionable.
Current Apple authority is still rechecked: an installation flag cannot safely
stand in for a different account, changed region or significant-update consent.

The native owner retires background checks with an epoch and rejects their late
responses. The renderer's generation guard independently retires its own reads.
Portal hosts remain inside the retained gate. Pending requests offer a check and
an explicit resend using the same saved Apple question; sending never grants access.

| File                 | Responsibility                                                                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `contracts.ts`       | Status-only bridge, conservative status parsing and allowed states                                                                          |
| `controller.ts`      | Injected bridge calls, duplicate suppression, stale response retirement, native change notifications and disposal                           |
| `gate.tsx`           | Existing themed controls for checking, parental approval, adult verification/review, pending, denied and retry; AppState refresh/suspension |
| `platform.native.ts` | iOS optional-module bridge and event cleanup; unavailable on a missing iOS module                                                           |
| `background.ts`      | One-shot eligibility probe with a time limit for work that runs while the app is not in front                                               |
| `platform.ts`        | No bridge for browser/desktop presentation                                                                                                  |
| `controller.test.ts` | Allowed/denied statuses, duplicate checks, notification authority, suspended/disposed responses, error privacy and strict-mode restart      |
| `config.test.ts`     | Actual Expo iOS mod output contains the declared-age capability and exact regional release policy                                           |

Android also returns no bridge. Supported iOS with a missing native module fails
closed as unavailable. The renderer receives only status; the native module owns
age data and consent identity. A native response notification requests a new
authority check; it does not itself admit the app.

Passive `checkAccess()` calls have a ten-second limit, named
`AGE_ASSURANCE_CHECK_TIMEOUT_MS` in `controller.ts`. Tests can inject
`checkTimeoutMs` through the controller's second argument. A timeout retires the
attempt and publishes the existing `unavailable` state: the gate shows
`AGE_ASSURANCE_UNAVAILABLE` and Retry while access remains blocked. Late results
from that attempt are ignored, including otherwise eligible statuses. Retry
starts a new check with a fresh timer; only its native result can admit the app.
Completion, suspension and disposal clear the owned timer. Suspension/disposal
also retire queued notification rechecks. Explicit Apple consent interactions
keep their existing lifecycle and are not limited by the passive-check timer.
No installation approval is persisted and no Apple eligibility, significant-update
or revocation check is bypassed. See the
[timeout implementation record](../../../../../../docs/implementation/age-assurance-timeout-20261026.md).

## Native and release boundaries

The [native module](../../../modules/amble-age-assurance/README.md) checks
`isEligibleForAgeFeatures` before any age request, uses modern regulatory features
when available and handles Apple's consent/acknowledgement interfaces. Config
embeds the reviewed `age-assurance-policy.json` and requested Declared Age Range
entitlement without a regional build flag. Policy applies significant changes by
verified original native build, not display version or an unverified local date.

Foreground checks preserve the admitted React tree; the native owner separately
blocks input during Apple checks and dismisses presented native screens when access
is blocked. The root also injects the existing public preview `closeActive` owner
for blocked results: it retires pending opens, closes native media/transport and
releases the host lease. Dismissal alone does not dispose those resources. This
callback does not stop agents or clear drafts. Listener cleanup, return paths, native preview behavior and draft
retention require renderer and installed-device evidence.

## Acceptance limits

The [implementation and retention record](../../../../../../docs/implementation/apple-age-assurance-20261013.md)
owns the release scope, privacy limits, retained workflow map and pending Mac/
Sandbox/physical-device gates. Source tests cannot certify Apple account behavior,
provisioning, native SDK compilation, consent revocation or a shipped binary.
There is no new backend consent-revocation endpoint in this feature.
