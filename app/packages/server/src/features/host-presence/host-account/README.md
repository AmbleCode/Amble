# Headless host entitlement

> Hosted voice was removed in 0.2.7. Passages here about voice leases or the voice human check are history.

Operator feature for a paid host that has no desktop UI. It is off unless the operator
sets `AMBLE_HOST_ACCOUNT_EMAIL` / `AMBLE_HOST_ACCOUNT_PASSWORD`, and released images and
defaults never set it. Use a **dedicated** account per shared host (see Constraints) and
treat the credentials as secrets.

A daemon with no desktop owner channel — the container image, a server, a homelab
box — can read the same server-verified host lease the desktop main process reads,
so remote live app preview, managed Amble AI and managed voice work without an
Electron owner. See [Paid account on a headless host](../../../../../docs/docker.md#paid-account-on-a-headless-host)
for the operator steps.

## Why it exists

Relay preview is gated on the host daemon's verified tier
(`features/mobile-viewer/client-preview/entitlement.ts`). That lease was only ever delivered over
the local-owner IPC route, which the daemon refuses for every TCP peer
(`owner-routes.ts` `requirePreviewLocalOwner`). A container daemon therefore stayed
Free and every remote preview answered `PREVIEW_PAID_REQUIRED`, regardless of the
viewer's account.

## How it works

`refresher.ts` mirrors the desktop adapter:

1. Sign in with the configured account (`/auth/v1/token?grant_type=password`).
2. Read the host lease from `POST /rest/v1/rpc/amble_server_connection` with the
   account bearer and the persisted host UUID.
3. Hand the validated lease straight to `PrivatePreviewHost.entitlement.update()`
   in-process. No IPC, no client message, no renderer.
4. Install the same account bearer, subject and host UUID into the daemon's managed-AI
   lease authorization (`createManagedAiLeaseAuthorization`). Without it the daemon can
   verify the `ai` entitlement but cannot mint a Amble AI credential, so the provider
   reports unavailable. The host UUID is this feature's persisted account host id, not
   the daemon's `srv_...` server id: the lease RPC keys on the UUID. The token is
   cleared when the session ends.
5. Renew at 50–70% of the lease or membership, whichever ends first. The cloud RPC
   issues 90 seconds, so renewal is normally 45–63 seconds.
6. Expose the live session (`session()`) for in-process installers. The managed-voice
   headless sync mints its own lease from it
   ([`features/voice/managed-voice/headless-sync.ts`](../managed-voice/headless-sync.ts)).

The account bearer is the user's own session, not the OpenRouter provisioning key.
It stays inside the daemon and is never placed on the wire, in a log or in a
provider snapshot.

Fail-closed rules match the desktop: an auth rejection or malformed response clears
paid access at once; a transport outage preserves the current lease until it lapses.

## Operator configuration

All four values are launch environment only. There is no default, no persisted
copy, and the password is never logged or sent to a client.

| Variable                               | Purpose                               |
| -------------------------------------- | ------------------------------------- |
| `AMBLE_ACCOUNT_ACCESS_URL`             | Supabase project URL (already used)   |
| `AMBLE_ACCOUNT_ACCESS_PUBLISHABLE_KEY` | Public publishable key (already used) |
| `AMBLE_HOST_ACCOUNT_EMAIL`             | Dedicated host account email          |
| `AMBLE_HOST_ACCOUNT_PASSWORD`          | Dedicated host account password       |

The host identity is a UUID persisted at `$AMBLE_HOME/host-account-id` (mode `0600`).
It is deliberately **not** `srv_...` server id: `amble_server_connection` keys on a UUID.

## Constraints

- **Concurrent hosts share one subscription.** `amble_server_connection` admits up to the
  tier's `plans.hosts` live hosts and returns that as `serverLimit`, so a headless host
  and a desktop signed into the same account can both hold a lease. A dedicated account
  per shared host is still clearer for audit; a desktop owner's account may be reused.
- The account must carry a paid tier. There is no test bypass and no fake tier; an
  unpaid account resolves to Free and remote preview stays denied.
- Credential material lives in the container environment. Treat it as a secret:
  prefer Docker secrets or an env file that is not committed, and never bake it into
  an image, layer, or release artifact.
- **Supabase may issue a short opaque refresh token** (observed 12 characters, not a long
  JWT). `TokensSchema` in `host-account.ts` must accept it; an over-strict minimum once
  rejected a valid sign-in and made the host fail closed to Free with
  `HOST_ACCOUNT_AUTH_REQUIRED` even though `/auth/v1/token` returned 200. Keep the bound
  low (`min(8)`) unless the project's token format is known to be longer.

## When it does nothing

Absent a complete `AMBLE_HOST_ACCOUNT_EMAIL` / `AMBLE_HOST_ACCOUNT_PASSWORD` pair, or
absent the public account access configuration, the feature is inert and the daemon
stays on the desktop/local-owner path exactly as before.
