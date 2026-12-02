# Account hosted usage

## Free account indicators (revised 2026-11-15)

Free accounts show only **Voice** in Hosted usage, with its existing daily usage
presentation. Free accounts have no remote viewing (local and direct LAN only; remote
preview and desktop are Pro and above), so the Remote viewing meter and its 30
minutes-per-month copy are gone from this section. Free hides Relay data, Relay requests,
and Video fallback; paid accounts retain the four hosted meters. The retired hosted-AI (`ai`) meter is still parsed (older hosts send it) and is never displayed. Provider
usage and Refresh remain reachable in the same section.

The optional `remoteViewing` report field stays in `@getpaseo/protocol/account-usage`
(additive-only protocol rule) and this section ignores it; `remote-viewing-allowance`
still reads it and is listed as needing an owner decision.

## Shared usage owners

Settings > Account > Billing (`screens/settings/billing-page.tsx`, moved from the Account page
on 2026-11-19) composes the public `index.ts` entry after the plan and membership/rewards. Claude Opus 5.5 supplied
the original design, retained for paid accounts:
name **Hosted usage** distinctly from provider usage, show both Relay meters,
keep video separate and show true reset dates.
Owner follow-up: full-width, twelve-pixel themed status bars lead every available
meter, with percentage used at the service name and exact amounts below. Pending
Exhausted bars cap visually at 100% while
reported over-limit amounts remain readable. Unavailable meters do not show an
empty bar that could imply zero usage.
The later owner clarification trims visible content to short names, bars,
used/limit and reset, retaining pending/stale labels. Metering details,
account scope, provider billing and diagnostic codes remain in the section info
tooltip. Provider usage and Refresh stay visible. Reset dates at midnight omit
the redundant clock time and keep UTC; other reset times remain explicit.
Owner clarification (October 7): use only **Video fallback** for the row title.
The section info describes reporting delay without adding a qualifier to the name.
Server telemetry metadata and account authorization retain their existing owners.

`transport.ts` reads authenticated `lyre-account-usage`. Electron uses optional
Main-owned `AccountBridge.usage`; native uses `expo/fetch` and its account bearer
owner; browsers use their account runtime. Responses are bounded, parsed and fenced
by identity/generation. Callers cannot select a host, tier, limit or service URL.

Queries stay in memory, use account/generation keys and poll every five minutes while
the retained panel is active. Opening/returning to Account and native foreground return
request a fresh read even when cached data is recent. Web focus uses the query owner's
focus refresh. Concurrent native foreground readers coalesce their refreshes, and
hidden panels remove their wake listeners. Auth denial hides retained values. `snapshot.ts` preserves
unavailable individual meters only within the same account, allowance and reset
period, marking their timestamps. Missing services remain unavailable, never zero.
Membership display facts are not quota evidence. App-only viewers keep their
restricted navigation; the Account composition adds no grants.

The public `useAccountUsage` hook shares this same in-memory account/generation
query with the signed-in Account plan badge on all platforms. Concurrent readers
reuse the same result; the badge names only a successful, matching account tier
and hides on failed reads. Hosted usage retains its last-known/error presentation,
refresh action, merge rules and lifecycle. No store purchase/status refresh or
selected-host lease supplies the badge.

The Billing page composes the public `refreshAccountUsage` operation after native
subscription status or a finished transaction is verified. It cancels any earlier
in-flight read before fetching this exact account/generation again, so an early
Free response cannot overwrite a newly verified paid result. The generation is
checked before and after cancellation. Native Account return also refreshes store
status through the existing controller, preserving plan selection and checkout.
This callback carries no tier or host identity and grants nothing. See the
[automatic-label refresh record](../../../../../../docs/implementation/account-plan-auto-refresh-20261013.md).

The SQL reader selects voice and AI without settling, sweeping or changing balances.
For Free it also reads the authenticated account's current UTC-month
`remote_viewing_months.reserved_ms / 1000` without reserving, refunding, updating or
creating rows. The timer table's absence reports unavailable; a present table with
no account/month row reports an unused allowance. Existing traffic enforcement is
unchanged even though Free no longer displays its traffic meters.
AI measured usage and pending commitments are percentages; currency limits remain
server-side. Relay snapshots use enforced account counters. Video uses the admission
owner's sampled query, with bounded one-minute caching after live authorization.
Usage rate limits have separate account keys from connection admission.

See the [implementation record](../../../../../../docs/implementation/account-metered-usage-20261005.md)
for rollout and validation. Browser fixtures are synthetic data, not deployed or
installed-device acceptance.
