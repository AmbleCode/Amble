# Amble Cloud account destination

`index.tsx` exports `AmbleCloudSettingsPage`, composed at `/settings/amble-cloud`.
The Settings Account group lists Account, then Amble Cloud on desktop and compact
clients, in Simplified and Full. No connected development computer is required
to find the page. Settings search finds cloud instances and subscription, with
anchors to the actual panels. All shipped locales include the new copy.

Instance controls are composed from `features/cloud/cloud-workspaces/index.ts`.
That feature owns configuration, authentication, account generation, polling,
drafts, lifecycle confirmations, uncertain outcomes, pairing, checkpoints and
spending limits. This page does not create infrastructure or grant access.

Update 2026-12-19: until the account has a cloud computer, hosted Cloud is one guide
(`hosted-guide.tsx`): what is included, then Sign in, Amble Pro plan, Turn on, Use it from your
phone. Only the current step has a control, and that control belongs to its existing owner: the
account sign-in, `subscription.tsx` (`placement="step"`) or the Cloud switch, which
`cloud-workspaces` hands over through `renderSetup`. A plan is marked done only when billing
confirmed it. With a computer, the page leads with one card holding the switch and the computers,
then usage, GitHub, environments and the plan. The guide shares `setup-steps.tsx` with
bring-your-own cloud.

Update 2026-11-17: Cloud is included with Amble Pro and above and is no longer a separate
$15 add-on. `subscription.tsx` shows "Included in Amble Pro" for Pro and above, and a single
"Upgrade to Amble Pro" action for Free (checkout) and Premium (in-place upgrade); a legacy
add-on that is still running keeps its renewal text and a Manage route (`useUpgrade().manageCloud`),
but nothing can be bought. Bring-your-own cloud stays reachable signed out. The paragraphs
below are the 2026-11-01 history.

Cloud subscription billing (2026-11-01): Cloud is a $15/month account add-on in its own
Stripe subscription, not a Pro/AI plan tier. `subscription.tsx` renders the truthful states
(loading, signed out, unavailable, not for sale, purchasable with the server price, active,
ending, and "Included in Amble AI") from the billing status `cloud` block, and reuses the account
checkout owner (`useUpgrade().checkoutCloud/manageCloud`; Stripe-hosted, desktop and web only, never
a store build). It is lazy-loaded by `index.tsx`. Design, SQL, test-mode evidence and the owner's
live steps are in
[`docs/implementation/cloud-billing-addon-20261101.md`](../../../../../../docs/implementation/cloud-billing-addon-20261101.md).
Earlier text below describing the page as "coming soon" is historical.
Latest full-use economic values: Cloud is a $15/month compute/storage add-on with
100 running hours and 10 GiB persistent storage per paid term, with outbound
data metered fairly (allowance announced when metering ships), with the running allowance enforced over a trailing 31-day window. The same Cloud
allowance is included in the $100/month Amble AI plan alongside managed AI and
higher relay/voice usage. Pro provides higher remote relay/voice usage without
bundled AI or Cloud. This supersedes the $29 standalone proposal. Cloud billing
is still inactive. The [current Cloud calculation](../../../../../../docs/plan/amble-cloud-pricing-20261101.md)
supersedes earlier 50-hour figures. The decision and activation requirements live in
[`docs/implementation/cloud-account-entry-20261022.md`](../../../../../../docs/implementation/cloud-account-entry-20261022.md).

The browser suite exercises the composed instance panel with injected service
responses and real themed Settings components. Settings task-group, route and
search tests cover the new entry point. Live source and native/device evidence
are recorded separately in the implementation record.
The fixture does not open pairing or transfer panels; their existing feature
suites retain those workflows. Permission requirements, recovery and create-draft
retention use the real Cloud panel and model.

The isolated current-Main navigation smoke passed Full/Simplified at desktop
and compact widths, including Account ordering, route entry, truthful billing
and compact Back/reopen. Four visually reviewed dark captures are registered
in the UI scrapbook; `output/cloud-account-entry-20261022/live-smoke1.json`
records the actual source inputs and preserved test-home identity. The composed
browser suite subsequently passed all 13 cases within the shared 30-test Cloud
run; its stable inputs and results are in
`output/cloud-web-access-20261022/retry2/`. The shared App type retry stopped at
the memory guard without compiler diagnostics; config/Desktop types did not run.
The full architecture command failed at the missing root-workspace `tsc` build,
and Cloud feature lint retains 25 findings. Passing browser checks do not make
those aggregate gates pass.

After the PC restart and explicit Main dependency membership adoption, the
focused retry passed 52 Settings unit tests and all 13 composed browser cases
with stable recorded inputs. See `output/cloud-account-entry-20261022/unit3.json`,
`browser3.json` and `restart-final.json`. Earlier failures remain historical;
Integration85 owns the pending combined type/architecture gate. This retry did
not run a preview or activate Cloud billing.

## Not shipped in the iOS and Android apps (2026-10-26)

Amble Cloud is not finalized, so the native mobile apps do not name or reach it.
`availability.ts` is the one gate (`isAmbleCloudAvailable`: browser and Electron
only). Metro resolves `index.native.tsx` and `i18n/resources/amble-cloud.native.ts`
on iOS and Android, so the Cloud screens, instance code and copy are not in the
native bundle; `/settings/amble-cloud` redirects to Settings home there, and the
rail entry and search rows are hidden. See
[`docs/implementation/mobile-no-cloud-20261026.md`](../../../../../../docs/implementation/mobile-no-cloud-20261026.md).
