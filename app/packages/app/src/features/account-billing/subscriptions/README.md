# Subscriptions

## Voice is not a plan feature (2026-12-15)

Owner decision: 0.2.7 removes hosted voice, and dictation and voice mode on the person's own
computer have no daily limit on any plan. Plan cards, the limits list and the fine print say
nothing about voice. `voiceDailySeconds` stays in `plan-facts.json` and the server table because
the account service still serves 0.2.6 and earlier. Other sections that quote voice minutes are
history.

## Short plan cards: 2026-12-13

Each card shows a headline, the price and three or four lines from `planHighlights`, which
leaves out whatever the tier below already gives unchanged. Every limit and the allowance rules
are behind **See all limits** (`plan-limits.tsx`), on web, desktop and Android. The words live in
`i18n/resources/plan-card.ts` for every shipped language; figures still come from
`plan-facts.json`.

## Billing tab (2026-11-19)

**Updated 2026-11-29:** the portal follows the account, not the computer. The billing reply's
`status`, term and renewal date describe only the subscription recorded for the computer asking,
while the Stripe customer is the account's. So the **Open billing portal** row (and Cancel
subscription) appear whenever the reply says `hasCustomer`, including on a computer other than
the one that bought the plan. A plan with an app store purchase shows that store's subscription
page instead, from the reply's `store` field (`billing-store-source-20261129.sql` plus the
billing function; a server without them omits it). `null` means no app store bills the plan; an
omitted field means unknown, and an unknown store never offers a Stripe cancellation (only this
computer's own Stripe subscription does). "Contact support" remains only for a paid plan with
neither a Stripe customer nor a store purchase.

Plans, cancellation, referrals and Hosted usage moved from Settings > Account to a **Billing**
tab (`billing` slug, `screens/settings/billing-page.tsx`) directly under Account. Account keeps
sign-in, computer pairing, the plan badge and deletion. `billing-overview.tsx` adds the held
plan, price/term/seats, next payment or end date, and an **Open billing portal** row. Payment
methods, invoices and receipts live in the Stripe portal (`managePlan`); the app has no invoice
list because the billing bridge returns none. A licence-only plan (store purchase or grant) has
no portal, so its row says so. iOS keeps subscriptions hidden and shows only usage. The page
reads account status through the bridge read-only and never signs in or out.

## Lineup change: 2026-11-17 (current; older sections below are history)

Amble AI (hosted models) is removed. The lineup is Free, **Amble Premium** (wire id
`premium`, formerly "Amble Pro"), **Amble Pro** (wire id `ai`, formerly "Amble AI"; from $50/month;
includes Amble Cloud: 100 running hours and 10 GiB), **Amble Business** (per seat) and
**Amble Enterprise** (contact sales). Wire ids are unchanged so older hosts keep working; the
app reads `pro` as `ai` and treats any unknown tier id as unknown (no entitlement, no throw)
through `normalizeTierId` in `plans.ts`. Premium and Pro quote the same relay allowance
(50 GB / 25,000 units) and 15 minutes of daily voice; Free has no hosted voice. The `ambleAi`
limit stays in `plan-facts.json` only so the drift check against the server table stays exact; it
is never quoted. Cards show only Premium and Pro. The $15 Cloud add-on is no longer sold:
Settings > Amble Cloud says Cloud is included with Pro and offers the Pro upgrade.

## Business and Enterprise are not offered in the app: 2026-11-29

Owner decision: both are advertised on the website only, and buyers contact
support@lyrestudio.net. No plan surface shows their price, seat stepper, purchase button or
contact link. A held Business plan keeps its name, seat count,
"Open billing portal" route, cancellation and referral note; seats and the billing term change
in the portal. `useUpgrade().checkout`, the web and desktop billing bridges and the billing
function still accept a per-seat Business checkout, and no UI calls it. The `team` block of
`plan-facts.json` is no longer read.

## Phone subscriptions without a computer: 2026-11-12

A signed-in phone account can prepare and verify a native subscription without
registering, connecting or signing a computer in. The plan belongs to the account;
a computer signed into that account later inherits its verified plan. Native
checkout explains that no computer connection is needed. Legacy host purchase
APIs retain ownership/live-host guards, and account subscriptions grant no
device/project permissions.

The account-only database migration was applied with owner approval and its
function hashes, account ownership constraint and service-only writer permissions
were verified. The simulator opens Apple checkout for the Free validation account
with zero registered computers. Xcode-local receipts do not establish Apple
server-verified paid activation. See the [implementation and evidence record](../../../../../../docs/implementation/mobile-subscription-account-only-20261112.md).

## iOS sales suspension: 2026-10-30

iOS omits the Account subscription owner and plan badge. The public iOS section is empty, the native subscription adapter refuses before SDK loading, and shared upgrade actions and recovery guidance omit purchase routes on iOS. Existing paid account/host entitlements, account connections, usage, deletion safeguards and Android/web/desktop behavior keep their owners. Required Apple age assurance and explicit deletion consequence disclosures remain active. See the [scope and validation record](../../../../../../docs/implementation/ios-subscriptions-disabled-20261030.md). Delivery is TestFlight for owner validation before any App Review/public release.

## OpenIAP upgrade: 2026-11-20 (6.5.1; first adopted 2026-11-04)

The app pins `expo-iap@6.5.1`, selecting Apple `4.2.1`, Google `4.2.1` and
Client Protocol `1.5.0`. Android uses standardized subscription offers and the
6.x `obfuscatedAccountId` purchase binding. Monthly base-plan selection, server
verification before acknowledgement and the iOS suspension retain their existing
owners. Native resolution/builds and store purchases remain pending. See the
[upgrade and verification record](../../../../../../docs/implementation/openiap-expo-iap-20261104.md).

## Cloud packaging decision: 2026-10-22

Latest owner direction: $100/month Amble AI includes managed AI, Cloud and its
higher relay/voice allowance. Pro remains $15/month for higher remote relay/voice
usage without bundled managed AI or Cloud. Cloud is a $15/month add-on with
100 running hours and 10 GiB persistent storage per paid term, with outbound
data metered fairly (allowance announced when metering ships),
enforced over a trailing 31-day window; the same Cloud pool is included once in AI,
without another $15 charge. This
supersedes the earlier $29 standalone proposal. Pro plus Cloud is $30/month.

This is the commercial definition, not implemented Cloud payment/entitlement
integration. The existing catalog still sells base Pro/AI only. Keep base tier
and add-on ownership separate, validate paid/expired/renewal state server-side,
prevent duplicate Cloud billing for AI, and preserve Pro/AI migration credits
and native-store authority. The existing managed-AI budget remains unchanged.
The latest full-use quota policy is Pro 50 GB relay /
25,000 units monthly and 15 voice minutes daily; AI 250 GB / 75,000 units and
60 voice minutes daily, with estimated hosted video fallback 5/25 GB. New
referrals are $1 discount/$1 credit with existing rewards preserved. These
supersede the earlier retained-limit proposal and still need coordinated runtime,
SQL and plan-copy rollout. Superseded for referrals: the owner decided on
2026-11-01 that referrals remain **$5 + $5** ($10 total), the `$1 + $1` change is
not proceeding, and already-issued rewards are preserved. See the
[full-use model](../../../../../../docs/plan/amble-max-usage-20261022.md).
Source and rollout work is tracked in the
[Cloud account record](../../../../../../docs/implementation/cloud-account-entry-20261022.md).

## Free indicators and plan copy: 2026-10-22

Free plan feature lists in `plans.ts` and the marketing pricing owner omit the
application-relay GB allowance line. The 30-minute shared remote viewing allowance
and cloud transcription remain advertised; paid relay GB lines are unchanged.
The underlying Free traffic limits, plan metadata and admission enforcement remain
with their existing owners.

Settings > Billing's Hosted usage section shows Free remote viewing time remaining
out of 30 minutes per UTC month and hosted Voice only. Paid accounts retain their
existing five meters. Refresh, Provider usage, account generation fencing, billing,
purchase/restore and host grants retain their owners. This presentation does not
activate a backend migration or deploy a service. See the
[implementation and retention record](../../../../../../docs/implementation/free-account-usage-20261022.md).

## Free remote viewing: owner decision October 20, 2026

Free includes 30 minutes per account per UTC month shared across remote app
previews and desktop sessions on all devices, alongside existing traffic limits.
Superseded for remote desktop on 2026-11-05: Free has no remote desktop away from the
local network, so the pool covers remote app previews only (see `Design.md`).
The host signs in; local/IPC and direct LAN viewing have no time cap. Paid plans
remove this time cap and retain their other limits. Existing grants and lifecycle
owners remain authoritative. The implementation record is
`docs/implementation/free-remote-time-20261020.md`; historical paid-only desktop
and unlimited-time preview descriptions below are superseded by ADR-0082.
Source implementation does not activate the database migration or qualify older
installed hosts, off-network media, mixed peers or physical devices.

# Native subscriptions

## Selected-plan checkout: 2026-10-29

The selected native plan card owns the priced Subscribe or Upgrade action. Choosing
another plan changes selection before checkout; it does not create a purchase. The
card uses the existing controller, verified account offer and store price gates,
including loading/unavailable feedback. A plan change or retry retires the previous
product's checkout before its replacement is ready. An unverified or malformed
status reply keeps checkout blocked after a late account refresh. Restore, account-generation
fencing, store management and server-before-finish remain with their existing owners.

This is a source repair for the App Review Select-button rejection. It is not
acceptance on a signed iPad/App Store build; see the
[repair and release checkpoint](../../../../../../docs/implementation/ios-subscription-select-20261029.md).

## Restore integrity: 2026-10-19

The native adapter applies the compatible OpenIAP #276 restore correction to the
pinned SDK. Apple Restore requires successful StoreKit sync before querying
purchases; sync failure or an unavailable sync API cannot become an empty successful
Restore. Both platforms validate the entire returned list against Amble's existing
purchase contract before processing any receipt. Only the `pending` and `purchased`
states the controller acts on are accepted; an unknown, blank or padded state refuses
the whole list as invalid restored data instead of leaving Restore without a terminal
status. Empty lists remain valid, and server verification still precedes transaction
finishing. Dependency versions and
native/store qualification are recorded in the
[update assessment](../../../../../../docs/implementation/openiap-update-20261019.md).

## Plan-card prices: 2026-10-13

Signed-in native subscriptions load the monthly metadata for both server-catalog
paid plans through the existing store controller. Each information card shows its
own store-localized price before selection, with loading/unavailable feedback.
Selection and retries preserve the selected plan; checkout still requires that
selected product's current price and existing verified account state. A second
plan's slow or failed lookup cannot block the first plan, reset purchase state,
or replace an Android product's checkout offer. Account generation and disposal
discard retired metadata responses. Restore, receipt ownership and host grants
retain their existing owners.

This is source/browser verification, not acceptance on installed iPhone build 18000054. See the [implementation record](../../../../../../docs/implementation/native-subscription-card-prices-20261013.md).

## Production readiness and recovery: 2026-10-12

Native status and transaction completion require `verified === true` for an
active, ending or expired receipt. Free may have no receipt; unknown or unrecorded
paid status stays failed and cannot enable another purchase. The controller
retains bounded server/store failure codes and clears them after authoritative
recovery. Account receipt refusal names the sign-in/Restore next step without
displaying raw provider errors. Restore and transaction delivery accept both
server-catalog paid products, independently of the currently selected checkout
plan; the server still derives the tier and verifies ownership before finishing.

The backend's non-granting cleared-history status recovery also recognizes an
explicit direct Sandbox binding under Production. Both private lists must contain
the database-issued binding. Production customers, fallback-only bindings,
verification, legacy-host requests, Google and other errors retain their refusal.
Receipt evidence is preserved and the lock is released; this path grants no tier.

These are tested source changes. The backend successor and native successor are
not deployed/installed by this audit. Live failed refreshes, same-account device
acceptance and actual public store qualification remain open. See the
[current readiness record](../../../../../../docs/implementation/subscription-production-readiness-20261012.md).

## Hosted allowance decision: 2026-10-05

## Cloud transcription and three-plan audit: 2026-10-05

Free includes five minutes of cloud transcription per account per UTC day; Pro retains
one hour and Amble AI/business four hours. This supersedes the October 4 Free exclusion.
Plan rows now say "cloud transcription" and explain the account pool, ten-second minimum
and daily UTC reset. Prices, capacities, remote app previews, relay and estimated TURN
allowances retain their current owners. See the
[implementation and verification record](../../../../../../docs/implementation/free-cloud-transcription-20261005.md).

## Free app-preview decision: 2026-10-05

Free includes local and remote live app previews within the existing application-relay
allowance. Host capacities, pooled client counts, pairings, hosted voice and TURN quotas
are unchanged. Paid subscription cards retain their capacity and hosted allowances.
Client recovery for a legacy `PREVIEW_PAID_REQUIRED` reply now identifies the host limit
and offers a host update, rather than claiming all remote previews require Pro. The
host's grant, isolation, quota and revocation owners remain authoritative.

## Hosted allowance decision: 2026-10-04

Paid cards quote 100 GB Pro / 1,000 GB AI shared application relay, 20 / 150 GB
estimated hosted video fallback per UTC month, and 1 / 5 billed voice hours per
UTC day. TURN display metadata stays outside the host entitlement payload and
is checked against the account gateway policy. The shared note explains direct
video, estimated overshoot, the ten-second voice minimum, account pooling and
UTC resets. Free advertises 30 minutes of pooled remote viewing per UTC month and
five minutes of hosted voice per day; hosted video fallback is excluded. Its byte
and request limits remain with the backend quota owner. Prices,
referral amounts, store purchase flows, and cancellation retain
their existing owners. See the
[owner-approved limits](../../../../../../docs/plan/amble-pricing-model.md#owner-approved-limits-2026-10-05)
and the [implementation record](../../../../../../docs/implementation/hosted-usage-limits-20261004.md).

Source integration for Settings > Account: Android uses Google Play Billing through
pinned `expo-iap@6.5.1`; iOS purchasing remains suspended as described above. Amble does not launch
a Stripe/browser checkout; the store controls any required payment authentication.
Subscription terms/privacy open in an isolated in-app
document view; the existing Sponsor link remains separate and unchanged.

Native startup refreshes the authenticated account's verified status even when
the selected store product is unavailable. A missing localized price still
disables checkout; free accounts retain Retry store connection, while active and
ending accounts keep their status, manage/cancel and restore actions. Catalog
availability cannot erase an existing entitlement. The October 9/10 physical
Samsung audit exposed this with unavailable Pro and a valid AI test purchase;
the source fix has unit/browser evidence but is not in installed code 9018.

`store-policy.ts` preserves configured terms, except Android maps the shared
Apple standard-EULA URL to the existing owner-approved, published Amble agreement
at `https://www.lyrestudio.net/legal/eula.html`. Android also upgrades that
agreement's legacy text URL to its HTML presentation. The plain-text copy remains
available as a download; both presentations derive from the same legal master.
iOS keeps its configured Apple link. The proposed successor EULA is an unpublished
draft and is not a purchase policy until adopted and published.

`index.ts` is the feature entry. Native composition lives in `section.native.tsx`;
the web/desktop composition in `section.tsx` is the **Upgrade** section, and its
`useUpgrade` controller also backs the onboarding provider step. It is mounted by
the Account settings route. Upgrades require an account, so while signed out the
plans render disabled with the membership reason and a sign-in route, and
`useUpgrade.checkout` refuses before reaching billing. An already-entitled tier
shows as included instead of for sale. `plans.ts` derives the two paid tiers and their feature lines from
`plan-facts.json`; `tier-limits.test.ts` asserts that file equals the daemon's
`TIER_LIMITS`, because the app bundle cannot import the server module. `billing-status.ts`
projects the billing reply, marks the current tier from the verified `tier`, and shows
each card's real monthly price from the display-only per-tier `monthlyAmounts` (no Stripe
price id crosses IPC). Checkout asks the account bridge for
`{ action: "checkout", interval: "month", tier: "premium" | "ai" }`; Electron main reaches
`amble-billing`, which selects the server-owned price for that tier, validates the returned
Stripe URL and opens it. The hosted browser uses its signed-in account bearer,
an account-owned billing-host RPC, and the same function. It validates the
Stripe destination before navigation. A client cannot pair a tier with a price. A build without that
bridge shows an inline explanation instead of a dead button, and plan copy never states
the internal AI spend cap.

Billing status and the host entitlement are separate reads: the account's paid term
gates billing copy, and each host daemon enforces that account tier from its server-verified
lease. After Electron main handles a billing action it re-reads the host lease and the
Amble AI bearer immediately (`mount.ts`), so a tier the server has recorded takes effect
on the host without waiting for the next background poll. A signed-in host renews that
lease every 45–70 seconds even on Free (`preview-entitlement.ts`): the
`amble_server_connection` row lives 90 seconds. The native purchase service no longer
uses that host lease as a purchase target; it resolves the account's durable purchase
binding internally. The heartbeat delivers a purchase made on another device within
about a minute. The host page shows the tier a connected
host verified (`server_info.hostTier`), which is host-scoped so it is accurate for an
app-only viewer. The client retains that tier through wire projection; an offline or
older host that omits it has no plan badge. The phone/client billing tier never fills
in a host plan. Each computer uses the account signed in to Amble on that computer;
a paid phone account cannot upgrade a signed-out computer or another host account.
Owner/Developer connections retain the host’s capabilities when the phone is signed
out, within their existing grants. The account summary describes the signed-in account.

Computer Overview retains the selected host's verified plan badge and connection controls.
Its contextual `HostSubscriptionNotice` card was removed by the owner on October 11, 2026;
the feature implementation remains available without mounting that reminder in Overview.
Settings Account shows the account's own subscription summary and controls; per-computer
plan notices were removed from that destination by the owner on October 10, 2026. Sign-in,
purchase/restore, provider choices, account usage/deletion and destructive guards
retain their existing owners. No lease, billing grant or permission changes occur.

The current account level now sits beside "Signed in with ..." in a themed badge
and wraps within the identity row on compact/enlarged-text screens. It shares the
existing authenticated Hosted usage query through `features/account-billing/account-usage`, which
returns the server-verified effective account tier on desktop, web, iOS and Android.
Free, Amble Pro, Amble AI and Business retain their existing display names. Signed-out,
loading, failed and mismatched-account reads show no claimed plan; identity and
generation changes retire old results. Upgrade/store controls stay in their existing
sections, and the separate summary card is no longer repeated there. This read adds
no purchase, receipt verification, entitlement refresh or selected-host claim.
Current hosts report their effective Free tier from the same entitlement policy
that enforces their limits, including after paid lease expiry. Older hosts that
omit this field stay unknown; the phone never supplies their tier.

Cancellation is offered in the same section, only while signed in and only when the
server reports a paid tier. It reuses the billing function's existing `portal` action:
Electron main opens the Stripe billing portal, the user confirms a period-end
cancellation there, and the `customer.subscription.updated` webhook stores
`cancel_at_period_end` while keeping the already-paid `paid_until`. The status reply
carries both fields through the desktop transport, so the section shows
"Cancels on <date>; access until then" and hides the cancel action once a cancellation is
recorded. Cancelling never refunds; the refund line and billing-help line both read
`BILLING_SUPPORT_EMAIL` from `support.ts`.

## Referrals (web/desktop checkout only)

For an existing referral installation, apply
`supabase/referrals-paid-alias-v015.sql` after `referrals.sql`. It repairs the
paid-invoice query's table/record alias collision without resetting referral or
billing data. The migration is idempotent and refuses an unknown function body.
The [September 30 release record](../../../../../../docs/releases/history/2026-09-30-v015-combined-release.md)
records the real PostgreSQL reproduction, exact deployed repair and subsequent
Stripe sandbox acceptance. Installed desktop acceptance remains separate.

Every account gets one auto-generated referral code (`AMBLE-XXXXXX`) from
`amble_referral_context`; the Upgrade section shows it with copy, count-only progress
and a redeem field. The friend redeems through `{ action: "redeem", code }`; the
server normalizes the code, refuses self-referral, allows one redemption per account
and requires that the account has never held a paid subscription or licence from any
channel. Native store billing has no referral discount, so `section.native.tsx` does
not render the panel.

At checkout `amble-billing` attaches a one-time coupon (`discounts[0][coupon]`) to the
session, including an already-open session created before the code was redeemed; the
coupon id is deterministic per redemption, so a retry reuses it instead of discounting
twice. Codes do not stack: one redemption per account and one coupon per checkout.

The referrer's side is settled only after the friend's first invoice is verified paid
by the subscription sync, which then credits the referrer's Stripe customer balance by
the same amount. A referrer without a Stripe customer stays pending until their own
first checkout creates one; the count-only pending amount is shown in the panel.
Reward credit is idempotent per redemption and is not clawed back by a later refund
(the friend's entitlement still follows the existing revocation path).

`supabase/referrals.sql` owns the codes, redemptions and reward projection; the
`amble_referral_admin` mutations are service-role only, and no client role can write a
referral table. `STRIPE_REFERRAL_AMOUNT_CENTS` (default 500 = $5.00) is the server-side
amount for both sides; the client never supplies it. Applying `referrals.sql` and
deploying `amble-billing` are operator steps, and the Stripe restricted key needs
customer balance-transaction access in addition to the existing coupon and checkout
permissions.

`controller.ts` owns purchase/restore state and ordering; `native-store.ts` is the SDK
boundary. Account tokens come through the account feature's public entry and never enter
receipt metadata, UI state, native store parameters or logs.

The account signs in, loads its store product/price, and requests a server-owned
account purchase binding before purchase. This UUID becomes Apple's appAccountToken
or Google's obfuscated account ID. It is a purchase-binding identifier, not an
app-preview grant or daemon server ID. The service keeps an existing owned host only
as an internal compatibility anchor for licence delivery; the client neither selects
nor receives it. One purchase applies to the account and its eligible hosts. A
conflicting active payment source blocks purchase.

Native success callbacks and restored purchases go through server verification and
durable recording before finish/acknowledge. The UI distinguishes processing, pending,
verifying, active, ending, expired, cancelled and failed. Failures retain the store
transaction for retry/restore. Store-returned monthly pricing is displayed; annual,
introductory and promotional offers are excluded. Previously acknowledged Google
transactions are not acknowledged again. Account/host teardown discards late UI results.

## Service and database

### Apple Edge runtime qualification: October 9, 2026

Both purchase and refresh entry points use the public
`supabase/functions/_shared/apple/index.mjs` adapter. Supabase's Deno 2.1.4
lacks certificate methods used by the pinned Apple 3.1.0 Node library and reports
a P-256 curve alias incompatible with its JWT dependency. The adapter supplies
Web Crypto ES256 and per-certificate operations; it changes no global prototypes.
The retained MIT-licensed upstream verifier owns trusted roots, Apple OIDs, chain
signatures/dates, OCSP signatures/CertID/status and app/environment models. Its
module wiring and pinned source hash are recorded alongside the original license.
Strict compact UTC parsing also refuses stale/missing OCSP dates instead of NaN
comparisons. Account/product/expiry checks and durable-before-finish remain owned
by the existing service/controller.

Node regression suites run through `pnpm test:supabase`. The separate
`apple-runtime-denials.deno.mjs` test requires Deno 2.1.4 and a generated disposable
PKI from `fixtures/apple-runtime-fixture.mjs`, passed as its sole script argument.
It serves signed OCSP responses on localhost and exercises real upstream chain and
revocation code, including stale, future, missing-date, unknown/revoked, wrong-CertID,
signature, trust-root and certificate-expiry denials. Fixture keys are generated
and removed locally; never use Apple credentials for this fixture. Actual deployed
purchase, restore and renewal evidence retains its separate release record.

Purchase-service RPC network and malformed-response failures use fixed
`STORE_RPC_UNAVAILABLE` / `STORE_RPC_RESPONSE_INVALID` diagnostics. Existing body
bounds and typed database refusals retain their codes; no response or credential
content is logged. These errors grant no access.

An authenticated account status read in explicitly configured Apple Sandbox can
recover from `STORE_APPLE_TRANSACTION_LOOKUP_NOT_FOUND` after the tester's purchase
history is cleared. It releases the verification lock and returns a non-granting
Free status, preserving stored proof and receipt history. A fresh purchase still
requires full verification and durable commit. Production, legacy host requests,
Google, purchase verification and all other errors retain their existing denial.

`supabase/functions/amble-mobile-subscriptions` authenticates the account and uses
`amble_mobile_account_purchase_context` to authorize the account and resolve its
internal purchase anchor. Apple evidence
is checked using the official App Store Server library, trusted root certificates,
current subscription status and verified JWS. Google evidence comes from the Publisher
subscriptionsv2 API using server-only service credentials. Account binding, product,
app identity, environment, monthly base plan and expiry must match. Client-supplied
price, expiry or active flags are rejected. Family-shared Apple purchases and billing
grace does not grant access in this initial policy. Google payment grace retains
verified benefits until Google's extended expiry time; account hold, pause, pending
payment and expired states do not grant access.

`supabase/mobile-subscriptions.sql` applies after `schema.sql` and `billing.sql`. It
retains live session/suspension checks while allowing email/GitHub/Google/Apple account
identities; adds private immutable account/host/store bindings, unique subscription
IDs, verification locks, owned-host reads and service-only updates. Its license trigger
combines native and Stripe sources so one source's expiry cannot erase another valid
source. Native access leases last at most ten minutes after verification.

Apply `supabase/mobile-subscriptions-license-projection.sql` after the tier and
Stripe revocation migrations. It records the verified Stripe tier in
`billing_hosts.tier`, independently of the combined host license. First introduction
rejects ambiguous backfill (including operator Business or native AI history);
reapplication preserves the recorded source tier. The trigger and private
`account_license` read select only current, funded source grants. A lower plan's
later expiry cannot extend AI, and an expired higher plan falls back immediately
to a valid lower plan without waiting for another write. Host revocation remains
authoritative; valid Business and source-free operator licenses retain their owner.

`node scripts/test-mobile-license-projection.mjs` executes real PostgreSQL regression
cases in empty cloned tables in a unique disposable schema inside BEGIN/ROLLBACK.
It needs the existing operator management token; it changes no real account,
receipt or host row. `--baseline` demonstrates the predecessor's expired-AI bug.
The migration is registered in the billing writer and SQL drift inventories.

An operator scheduler must call `amble-mobile-subscriptions-refresh` frequently enough
to refresh each subscription before that lease expires (initial proposal: every two
minutes). Its bounded oldest-first batch refreshes current store state, including
cancellation/expiry/revocation. Failed verification stops extending access. It polls
expired subscriptions for thirty days; later renewals require client restore. Google
replacement-token upgrades and host transfers remain unsupported. Queue latency,
store API quotas and function execution limits must be tested before activation.
The initial source integration did not deploy these resources. The
[October 9 Google audit](../../../../../../docs/releases/history/2026-10-09-google-play-billing-audit.md)
records the current production-project configuration, tester restriction, function
deployment, Play products and physical Android attempts separately. The refresh
handler records the verified product tier so an AI renewal cannot silently fall
back to Pro.
The [October 10 successor](../../../../../../docs/releases/history/2026-10-10-google-play-readiness.md)
records Pro/AI sandbox acceptance and the deployed license correction. Current
polling can leave a renewal gap between store expiry and the next verification;
Google authenticated Pub/Sub delivery is deployed. Actual Play test delivery,
app-closed renewal and app-closed revocation passed on the retained Samsung artifact;
exact updated Play-artifact acceptance remains open. The tester allowlist is still
enforced. See the [October 10 readiness record](../../../../../../docs/releases/history/2026-10-10-google-play-readiness.md).

## Google real-time notifications

Apply `supabase/mobile-subscriptions-google-notifications.sql` after the license
projection migration. Deploy only `amble-google-play-notifications/index.js` for this
additive endpoint. The existing mobile functions and Apple routing keep their owners.
Gateway JWT verification is disabled for the new endpoint because it verifies Google's
signed OIDC identity before reading the body; ordinary app bearer tokens cannot authorize it.
Its server-only settings are `GOOGLE_RTDN_PUSH_EMAIL`, `GOOGLE_RTDN_AUDIENCE` (the exact
HTTPS endpoint), and `GOOGLE_RTDN_SUBSCRIPTION` (the full Pub/Sub subscription name).
Use authenticated, wrapped push delivery, a dedicated identity without project roles
or keys, and the Pub/Sub service agent's Token Creator grant on that identity only.
Google's notification publisher needs Publisher on the dedicated topic only.

Notifications resolve only an existing current receipt and durable binding. The normal
authenticated purchase route admits a new token; a notification cannot enroll a new
account or replace a receipt. Existing Google sandbox/binding restrictions apply.
Each bound event re-reads Publisher state and uses the existing receipt lock and trusted
commit; old events and duplicates cannot restore revoked access. Provider/lock/audit
failures remain retryable, with 10–600 second exponential backoff. The scheduler remains
recovery, not evidence that a notification was delivered.

`amble_private.google_notification_events` stores token-free metadata. Pending refund
review tokens and orders stay in service-only `google_refund_reviews`; the endpoint
makes no refund decision or automatic entitlement change. Production operations need
an assigned queue-monitoring owner who responds through Google's refund review API
within 24 hours, plus failed-push/backlog monitoring. A queued item alone does not
prove that obligation is operationally covered.

## Configuration and activation checklist

Public mobile build variables:

- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (publishable or matching legacy anon key only)

Server-only variables:

- Existing Supabase URL, public key and administrative key.
- `AMBLE_MOBILE_BILLING_ENABLED=true` only after the acceptance gates below.
- `APPLE_PRO_MONTHLY_PRODUCT_ID`, `APPLE_BUNDLE_ID` and `APPLE_APP_ID`.
- `APPLE_STORE_ENVIRONMENT=Sandbox` for an isolated test lane, or `Production` for
  shipping. Production requires a positive `APPLE_APP_ID` and always queries the
  Production API first. Only HTTP404 with Apple's numeric4040010 can retry Sandbox,
  and only for a binding in operator-configured `APPLE_STORE_SANDBOX_BINDING_IDS`
  (at most32 authorized durable UUIDs). Receipt/account/app/environment/signature
  and current-status checks still apply. Other errors never retry Sandbox.
- `APPLE_IAP_PRIVATE_KEY`, `APPLE_IAP_KEY_ID`, `APPLE_IAP_ISSUER_ID`.
- `APPLE_ROOT_CERTIFICATES_BASE64`: JSON array of base64 DER Apple root certificates
  obtained and verified from Apple's PKI. These are public trust anchors, not supplied
  by a purchase receipt. Never accept receipt-provided roots.
- `GOOGLE_PRO_PRODUCT_ID`, `GOOGLE_PRO_MONTHLY_BASE_PLAN_ID`, `GOOGLE_APP_PACKAGE`.
- `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` with the minimum required Publisher access.

- `GOOGLE_STORE_SANDBOX=true` for test purchases, `false` for production. Separate
  test projects remain the default. On an owner-authorized existing backend, set
  `GOOGLE_STORE_SANDBOX_BINDING_IDS` to a comma-separated list of up to 32 private
  Google purchase-binding UUIDs. The database must resolve the caller's binding to
  this list before exposing Google products or preparing/verifying a purchase;
  scheduled verification enforces the same list. This permits Google tests while
  retaining Apple's selected environment. Other accounts receive no Google catalog
  and cannot create a purchase. With no explicit list, the Google/Apple environment
  match is still required. A list is invalid in Google production mode. Removing
  a tester stops extending its verified lease; existing ten-minute lease bounds
  still apply. Never put the list or service credentials in a client build.

- `AMBLE_SUBSCRIPTION_TERMS_URL`, `AMBLE_PRIVACY_URL`: approved HTTPS policy documents
  on Amble's first-party domains, presented before purchasing.
- `AMBLE_MOBILE_REFRESH_TOKEN` (legacy `AMBLE_MOBILE_REFRESH_TOKEN` accepted until 2027-05-16): separate operator scheduler secret, at least 32 characters.
  Send in a Bearer header; never in the app or a URL. Configure the refresh function's
  gateway auth to admit this operator route while retaining its own secret verification.

Preserve Android production `net.lyrestudio.lyre`, the existing iOS bundle ID, debug IDs,
desktop identity and the coordinated exact protocol pins. Store products must match the actual signed
production app; debug-package products do not prove production behavior.

The package manifest/lock records the SDK. Release validation registered the Expo plugin
for standard builds and excluded the SDK from the existing F-Droid native autolinking.
The integrity-verified 6.5.1 JavaScript package is prepared without install scripts;
native projects and artifacts remain unchanged. A fresh native build is required.
Expo Go/older binaries cannot
load the module and report unavailable. F-Droid/alternative distributions are not
validated purchase routes. The identified Expo IAP and OpenIAP source licenses and
hashes are in `legal/licenses/mobile-subscriptions-provenance.json`; generated legal
outputs still need regeneration by the receiving owner before distribution.
The resolved native dependency inventory and remaining transitive notices still require
artifact verification. The pinned Google POM selects Play Billing 9.1.0 and Kotlin
stdlib 2.2.0; do not infer compiled compatibility from the app's existing Kotlin setting.
The [upstream installation guide](https://www.openiap.dev/docs/setup/expo)
describes the plugin/native-build prerequisite. No SDK configuration option carries
server verification credentials or enables alternative billing.

Before release: apply/test migrations in a separate environment; configure products,
public auth and email OTP delivery; configure verified server credentials, policy URLs
and scheduler monitoring; review storefront terms; build signed native candidates;
test purchase, pending approval, cancellation, restore, app restart, account/host
mismatch, refund, renewal, scheduler outage and entitlement delivery on physical
iOS/Android. Native store SDK compatibility, App Store/Play setup and live payment
acceptance are **not established** by source/unit tests.

References: [Expo IAP source](https://github.com/hyodotdev/openiap/tree/main/libraries/expo-iap),
[Apple server library](https://github.com/apple/app-store-server-library-node),
[Google subscription state](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.subscriptionsv2).

Google tester integration (October 10) retains the operator-owned
`GOOGLE_STORE_SANDBOX_BINDING_IDS` allowlist (at most 32 valid durable binding UUIDs).
The database resolves each binding after account authorization; clients cannot enroll
themselves. Non-testers receive no Google products and are refused before prepare,
verification or mutation. A configured restricted Google Sandbox lane can coexist
with Apple Production without relaxing either provider’s receipt environment check.
Verified Google grace retains access only until the Publisher API expiry; hold/pause
and expiry deny access. Refresh commits the verified tier and logs only fixed local
begin/verify/commit stages, never exception text, bindings, proofs or credentials.
Actual integrated deployment is recorded separately; do not overwrite these safeguards
when updating shared Apple modules. Android released the narrow native section patch
for coordinated integration. Startup refreshes existing backend entitlement even if
the selected SKU cannot load; missing prices keep checkout disabled and offer store
retry to Free accounts. Teardown still prevents retired-account results from applying.
The internal store-policy helper maps only Android's exact Apple Standard EULA or
approved Amble eula.txt configuration to the approved Version1.0 eula.html page.
iOS/web and other explicit policy URLs remain unchanged. Controller/SDK, shared
backend contracts and frozen IPA18000046/APK9018 are unchanged. See the October9
local iOS record for Mac source and verification; The published HTML policy record is
docs/releases/history/2026-10-10-eula-page.md and is included in Main.

October 12 continuation: the independently reviewed non-granting Sandbox status
recovery is deployed to purchase and refresh; exact normal Dashboard exports match
all 20 source rows. The scheduler now logs a fixed allowlisted BillingError code
with its local stage, falling back for arbitrary messages/codes or structural fakes.
Authorization, lock release, verified commit and response shape are unchanged.
The current subscription readiness record separates live diagnostics from renewal
acceptance and keeps the complimentary reviewer grant separate from purchase review.

## Free remote viewing - October 20, 2026 receiving addendum

This dated account-time decision supersedes earlier unlimited-time or paid-only
remote-viewing descriptions in this historical guide. Free retains its existing
traffic/request limits and includes 30 minutes per account per UTC calendar month
shared across remote app previews and remote desktop on all devices. Concurrent
sessions add their time. Host sign-in is required when the validated backend
capability activates this allowance. Local/IPC and authenticated direct LAN remain
unlimited; paid plans remove the Free timer while keeping their other quotas.
Existing pairing, project/device grants, desktop permission, messaging and agent
work keep their current owners. This is a private receiving proposal, not proof
of distributed hosts, a published site or connected-device acceptance.

The canonical facts remain in plan-facts.json and the existing plan/settings owners. See docs/adr/0083-free-shared-remote-viewing-time.md and docs/implementation/free-remote-time-20261020.md.

### Current Free receiving proposal - October 20, 2026

Earlier receiving149 status notes describe their historical inputs. The current
private proposal uses the actual receiving185/186 source with protocol beta.163,
retains the newer upstream bootstrap changes and includes the reviewed test-only
successor. The isolated common18 native check passed; its separate wrapper console
failure remains recorded. The local-proof negative control produced exactly six
expected assertion failures with ten preservation passes; corrected proof16,
route32 and Session5 pass. Each body released its lease and closed owned processes
and ports. These are loopback/mocked-backend checks, not current combined-source,
installed, mixed-peer, physical off-network or release acceptance.

The private receiving-current185 proposal binds exact preimages, selective hunks,
reference paths and evidence. Independent receiving review and affected combined
checks remain required. No additional database, provider, install, publication or
source application occurred. The earlier authorized additive Supabase migration
is the only live backend change from this lane; host/site distribution is pending.

## Native purchase gating (v0.1.9)

The native card offers a purchase only from the account plan the server reports (`native-entitlement.ts`, `planOffer`). The held plan and lower plans show "Current plan" / "Included in your plan"; upgrades are offered only over this store's own Apple plan; anything else is managed where it was bought. An unreadable plan, or a last-known one, offers nothing. The server enforces the same rules in `prepare`. See `docs/implementation/mobile-subscription-20261026.md`.
