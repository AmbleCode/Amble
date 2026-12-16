# Product help and engagement

Settings > Support > About composes the public `index.ts` entry. Help/FAQ opens
inline. The first Library session offers one **Need a walkthrough?** button,
centered on mobile and in the Library header's top-right on desktop. An explicit
click, or About's permanent **Open guide** action, opens `/walkthrough`. The old
`/settings/about?walkthrough=1` request forwards to that route.

## Full walkthrough (2026-10-18 successor composition)

The explicit route composes `FullWalkthroughScreen` through onboarding's public
entry and its retained interactive screen. The voluntary sequence omits Account;
the optional fresh-install account choice belongs to `features/first-launch`,
and explicit account setup remains in Settings. Legacy guide OAuth return links
forward to Settings Account so the existing sign-in owner can verify them.
Platform-specific work-style, permissions, connection, computer-name and coding
agent controls retain their existing owners and applicability.

Opening the route hydrates saved progress and starts at overview without clearing
the selected computer, providers, viewer scope or work-style choice. A pending
provider restart checkpoint is preserved. Load failures offer Retry and Close
guide with `ONBOARDING_STORAGE_UNAVAILABLE`. Opening the guide grants no access;
startup retains Library, selected work and invitation/app-only precedence.

Every voluntary sequence has a final connection/project video lesson. **Skip to
video**, optional connection continuation and provider completion/skip can reveal
it without changing selections or marking completion. The bundled movie requires
an explicit play action; watching is optional. Written instructions remain
available, including when the asset cannot load. Leaving or hiding the page
disposes the player through its existing owner.

**Close guide** returns to About without marking completion. **Open Amble** saves
through the existing Finish owner and returns to `/`, where normal selected-work,
Library and restricted-viewer routing decide the destination. An unfinished
provider restart checkpoint remains pending. Closing, losing focus or unmounting
retires a pending completion operation: its owned write may settle, while a late
result cannot replace a newer destination or show an error in the retired view.
Actual choices already made remain saved.

See the [optional account record](../../../../../../docs/implementation/first-launch-account-20261017.md),
[final video record](../../../../../../docs/implementation/walkthrough-final-video-20261018.md)
and [lifecycle review](../../../../../../docs/implementation/completion-video-review-20261018.md)
for retention, exact inputs and validation limits. The older
[full walkthrough record](../../../../../../docs/implementation/full-walkthrough-20261017.md)
retains its historical scope; it does not qualify later source or installed playback.

The offer records its first presentation with the device-local
`lyre.product-help.walkthrough-offered.v1` AsyncStorage key. Session visibility
is not persisted: ignoring the button leaves it available during that session,
and later app launches keep it in Settings. Opening the Settings refresher also
consumes an unused offer. Initialization waits for route/parent visibility,
shares one in-flight read/write, and tolerates unavailable storage. Subscriptions
detach on unmount; late hydration cannot revive a consumed offer. Showing the
offer neither opens the guide nor changes configuration.

The earlier contextual explanation model and presentation-only onboarding entry
remain in source for their existing consumers and historical coverage. They no
longer render the walkthrough reached from Library or About. Their October 8
presentation and October 15 localization evidence does not qualify the restored
interactive flow.

`search/index.ts` exports translation keys and explicit control anchors to the
existing Settings search builder. Searching the selected language reveals a
button; it does not open the guide. Help, FAQ, the first-session offer, guide
entry and chrome, sharing, rating and Android exit confirmation use the existing
i18n resources in all nine shipped locales. The restored setup content retains
its existing English copy; the former explanatory guide's translation coverage
does not establish full walkthrough localization. Existing Settings entries are
retained. Native/browser share adapters receive the translated message without
owning translation state.

Language changes preserve the open FAQ. Engagement feedback stores
its translation key and store value so completed or late feedback uses the current
language. Computer names, store brands, website URLs and diagnostic codes retain
their original values. The full walkthrough supplies translated Back, Walkthrough
and Close guide labels to the existing onboarding layout.

Android and iOS offer voluntary Rate Amble, through Google Play or the
documented Apple app 6811506229 review URL respectively. Store names, feedback
and errors match the platform; other platforms expose no rating action.
Opening Help or Share never prompts for a rating. Public App Store availability
and installed-device acceptance are not established by these source checks.

`rating-prompt/` separately asks iOS and Android for their own rating sheet
(StoreKit review request and Play In-App Review, through `expo-store-review`); web
and desktop do nothing. The only trigger is a successful live preview: leaving a
phone preview (app library viewer, remote app, simulator) that showed a live app
and was not failing, reloading or reconnecting. Never at launch, within ten minutes
of a preview or agent failure, in the background, more than once per app version or
more than three times a year. There is no pre-prompt, sentiment gate or incentive,
and the platform decides whether a sheet appears. F-Droid builds leave the native
module out. Only the asked version and ask times are stored, on the device.

The owner's note and **Send comments** (the Amble Discord) sit in Settings beside
the manual **Rate Amble** row, on Android and iOS only. The note is static Settings
text and is never shown with, before or after the native sheet: Apple guideline
5.6.1 disallows custom review prompts, and Google's In-App Review guidance forbids
questions before or during the card and overlays on it. Non-English wording of the
note is a machine draft.

Product sharing uses React Native Share on Android/iOS and Web Share
when available in a browser. Both sharing and explicit Copy link use the
canonical website, `https://www.lyrestudio.net/`, and the factual predefined
message on every platform. The public branding entry owns `LYRE_WEBSITE_URL`;
rating opens the platform's store. Clipboard actions remain explicit.
One **Share Amble** entry opens the existing dropdown menu: an anchored
popover on web and desktop and a sheet on compact native screens. Its **Share link** and
**Copy link** choices call the same platform ports. Opening the menu performs
neither action. Copy searches reveal the visible Share entry; the copy action
remains inside it. The shared menu engine owns dismissal, keyboard/focus return
and iOS selection after native dismissal.
Unavailable sharing, cancellation and safe diagnostic errors have distinct text.
Opening a share sheet does not claim delivery. Pending actions prevent duplicates.

Unit tests cover the retained guidance model and mocked native/browser adapters.
Chromium tests use the shipped Settings primitives and theme tokens for the
explicit walkthrough entry, sharing results and search targets. Full walkthrough
state and rendering checks are tracked in its current implementation record.
Native mock checks do not establish installed-device acceptance.
See the [localization record](../../../../../../docs/implementation/tester-help-localization-20261015.md)
for source-bound checks, visual evidence and linguistic/native acceptance limits.

## Help from the ? menu (v0.1.9, October 22, 2026)

The **Help & support** entry is restored after its explicit
[v0.1.8 deferral](../../../../../../docs/implementation/help-center-20261018.md#v018-deferral--october-19-2026).
`SidebarHelpMenu` composes public `HelpCenterSheet` with explicit walkthrough,
diagnostic and issue-report callbacks. Help overlays the retained workspace;
closing it changes no route, selected work, drafts or running task. Reopening
starts a fresh help query. The other ? actions and host version hints remain.

The bundled catalog now contains 55 guides in ten topics: Getting started,
Computers & access, Projects & workspaces, AI & agents, Bot & Spaces, Previews,
sharing & publishing, Files/Git/terminals, Activity & schedules, Settings & add-ons,
and Troubleshooting & support. Each article supplies an introduction, numbered
steps and concrete recovery. The original eleven translated answers remain the
introductions for their existing article identities.

`help-center-model.ts` owns topic membership and projects translation resources.
It searches topic labels, titles, introductions, steps and recovery text locally,
with case/accent-insensitive, all-word matching. Typing searches all topics and
expands matching answers immediately; Browse topics narrows the visible catalog.
Expand answers and Collapse answers operate on the visible set and preserve other
articles' expansion. Counts come from the actual filtered catalog. Walkthrough,
Diagnostics and GitHub issue actions stay reachable in the sheet footer, including
the no-results state. They run only after an explicit click.

`i18n/resources/help-center.ts` owns the new resource namespace and ten-language
navigation. Existing translated titles/answers are reused. Russian detailed
guides use the complete catalog in `i18n/resources/help-center-ru.ts`. Other
non-English locales currently use explicit English fallback for new details,
with a translated notice. Source translation does not establish installed
native-sheet acceptance.

navigation. Existing translated titles/answers are reused. New detailed guides
currently use explicit English fallback; a translated notice discloses this in
non-English locales. This is not a claim of fully translated guide bodies or
installed native-sheet acceptance.

Reading Help needs no account, host connection, provider, permission request or
inference. It creates no backend, route or agent until someone presses **Ask Amble**
in the footer. Ask Amble and the New Bot starter share the Amble Helper owner in
`features/agent-session/bots/amble-helper/`: the first press makes the device Bot
named **Amble Helper** from the shipped help content and opens it, later presses
open the same Bot, and after deletion the next press makes a new one. It starts with
no Space, computer binding, schedule or capability grant, and its instructions stay
within the 16,000-character Bots limit and tell it to say when it does not know.
Newer Tasks, environment and Bot capabilities are described
conditionally and remain gated by their existing host, platform and permission
owners. See the current
[implementation and verification record](../../../../../../docs/implementation/help-support-v019-20261022.md)
for research, the retention map, exact checks and acceptance limits.
