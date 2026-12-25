# Native app invitation links

## Desktop download after a QR scan

The chooser's Download action uses an immutable versioned Windows installer in
`AmbleCode/amble-releases`. Its explicit known-public pin is currently **0.1.7**,
independent of a private app version such as `0.1.8-test`. Advance that pin only
after the public versioned installer has been verified. `relayDesktopDownloadUrl`
accepts only a complete stable version and constructs the fixed repository/tag/
filename; invitation fragments, URL/config overrides and unversioned aliases
cannot select a destination. The separate All releases action stays available.
This does not alter enrollment, parsing, grant scope or browser/deep-link routing.
The October 16 source preparation and pending checks are recorded in
`docs/implementation/windows-versioned-installer-20261016.md` at repository root.

## Invitation routing

`relay-link.ts` owns the shape of a shareable link: the fragment keys, the
bounded parse, the `amble://` deep link and its `https` form, and the one
in-app route (`relayLandingHref`) every owner of a link builds. The fragment
is the only trusted part of a link; a path, query or credential word is never
read from one.

Each key maps to one grant kind and one parse, so a link cannot be relabelled
into a different authority: `offer` is a `amble-owner-v1` connection offer,
`developer` is a project-scoped `amble-developer-v1` invitation, `invite` is an
app invitation and `teaminvite` is a team envelope. `developer` shares the
`pair` authority with `offer` and is kept apart by its fragment key, because
the owner and developer paths enroll through different owners. Its payload
lives in `features/remote-routes/remote-access/developer-invitation.ts` with the owner link.

Keys also differ in where a shared `https` link lands. `offer`, `invite` and
`teaminvite` resolve to the `/join` chooser, because the person has to choose
between the browser and the desktop app. `developer` resolves to `/developer`,
a single review-and-accept screen: a browser is a first-class holder of a
developer credential, so the person pasting `https://app.lyrestudio.net/developer#developer=…`
into their address bar is already choosing the app. `relayLandingHref` owns
that mapping, so the startup route, the landing route, the URL dispatcher and
the unmatched route cannot send one kind of link to different places. The
`amble://pair#developer=` deep link still enrolls immediately, because opening it
is the person choosing the app.

An `https` link with an invitation fragment is a shared link, so it resolves to
the chooser — the landing route, the startup route and the unmatched route all
hand it there, and `dispatch.ts` routes later `Linking` events the same way. A
`amble://` deep link is a hand-off from the operating system after the person
opened the link, so it enrolls immediately. `/join` is the canonical path but
not the only one: the daemon and CLI pairing QR puts the offer at the origin
root, and links printed by earlier releases keep whatever path they had.

`relayLandingHref` appends the fragment to the path instead of passing it as a
router param. A param value is percent-encoded by the router, which turns
`offer=<code>` into an unreadable invitation; the fragment charset is base64url
plus `=`, so it needs no escaping.

`native-intent.ts` is the dependency-free public entry used by Expo Router's
`app/+native-intent.tsx`. `index.ts` exports the invitation screen for the thin
`app/preview.tsx` route. The route stays outside the startup-protected stack so
cold-start/onboarding redirects cannot discard its pending invitation.

The locked Expo Router 6.0.23 custom-scheme extractor drops URL fragments. With no
`/preview` route, a generated `amble://preview#invite=...` also reached the generated
not-found screen outside the app root, instead of its Linking listener. Native
intent now rewrites only the Amble preview destination to a relative `/preview`
path, retaining the bounded fragment unchanged. No enrollment occurs before
providers mount. Unrelated owner links/routes retain their existing behavior.
See [Expo's native-intent contract](https://docs.expo.dev/router/advanced/native-intent/).

The fragment remains transient navigation input, never displayed, logged or written
to onboarding/account storage. The screen reuses the client-preview public parser
and bridge. Accept is explicit; opening a link, rendering, StrictMode effect replay,
or duplicate button input does not start another enrollment. The native global
OfferLinkListener delegates its preview branch to `handleBackgroundPreviewInvitation`.
That public helper excludes native invitations and the explicit `/preview` URL on
web before enrollment, so the screen has one consumer on both platforms. Other web
link destinations and pasted-link behavior retain their existing owners.

The bridge resolves only after saving the returned native credential. Success opens
`/viewer`; it does not create an owner/developer host. The host still verifies the
offer, identity, expiry, single-use code and app-scoped permission. A missing bridge
allows explicit retry because no enrollment was sent. Once enrollment was invoked,
failure is uncertain: the screen offers Check saved apps and requests a fresh link,
without replaying the potentially consumed code. Raw bridge failures are suppressed.

Route replacement/unmount retires UI completions. It does not pretend to cancel an
already authorized bridge operation: the current bridge has no abort port, and an
accepted credential may finish saving after the user leaves. Check saved apps is
the recovery path; no extra credential or background polling owner is introduced.

The added source fixtures exercise the installed Expo native extractor/hash parser
for cold and warm input, fragment preservation, malformed/oversized links, unchanged
owner routing, explicit acceptance, duplicate input, StrictMode, unavailable/uncertain
outcomes, replacement and late cleanup. The coordinator's September 13 run passes
31 route cases, two responsive browser cases at 390/1024, full App types, scoped
style and architecture. The earlier 46-case combined run includes the unchanged
pasted-link regressions. Independent source review accepts the correction; evidence
is recorded in `plans/v1-release-completion/reviews/impl-review-native-invitation-route-20260913.md`
at the repository root. A fresh package and
Samsung cold/warm acceptance test remain required; this source change does not make
the existing beaf07c APK a passing candidate.
