# Managed voice input

> **Hosted voice removed in 0.2.7.** Only the guest runtime (the computer's own speech model)
> and `input-runtime.ts` remain. The cloud lease runtime, its Supabase client, the owner routes
> and headless sync are gone. Sections below that describe them are history. The protocol
> schemas keep the `free` and `pro` tiers for older apps.

## No daily limit on this computer's speech: 2026-12-15

Owner decision for 0.2.7. The five-minute daily ledger (`guest-ledger.ts`) is deleted; an existing
`guest-voice-usage.v1.sqlite` is left in place and never read. The `guest` status reports
`remainingMs: 300000` at all times, because shipped apps refuse to record without a positive value
in that range. One job at a time, the 120-second clip bound, the 45-second deadline and the burst
limit are unchanged. Sections below that describe the allowance or the ledger are history.

## Idle cloud status cost: 2026-10-13

An installed lease retains local readiness and exact expiry while idle, with no
recurring cloud status read. The voice Session owner acquires source-owned demand
and awaits fresh admission before its first input; queued input shares that read
and stop/cancel remains immediate. Active sources and submitted audio retain
fifteen-second status checks. The final released demand stops passive checks;
local expiry, account retirement, predecessor handling and final usage publication
retain their existing owners. Guest/local input does not start a cloud read.

Optional `prepare` and `trackDemand` methods compose through this feature's public
entry and the voice-input wrapper. Older injected runtimes retain their current
admission behavior. The account owner's short-lease renewal remains; no account
JWT or new cross-process protocol enters this runtime. Scope, checks and installed
acceptance limits: repository-root
`docs/implementation/supabase-cost-reduction-20261013.md`.

## Shared cost and human verification gates: 2026-10-07

The Supabase service owns aggregate spend/burst ceilings and screening of new
Free-account bursts before provider dispatch. The host integration admits only
the bounded `VOICE_VERIFICATION_REQUIRED` diagnostic, and managed STT forwards
that exact code so clients can recover while retaining audio. Other managed
provider error content remains sanitized. Existing account/host admission,
per-account quota, local voice, provider selection and consent keep their owners.
No account JWT, proof or Turnstile secret enters this runtime. See root
`docs/cloud/abuse-protection.md` for both additive migrations, rollout order and
the separately configured public verification service.

## Signed-out local input: 2026-09-14

`createVoiceInputRuntime` composes the existing managed credential owner with
`guest-runtime.ts`; no anonymous paid transcription endpoint is exposed. When no
verified cloud lease exists, a ready local dictation worker supplies five minutes
per host installation per UTC day. Paired clients share that host's allowance.
An installed cloud Free lease, including an exhausted one, takes precedence; Pro
remains unchanged. Account transitions abort in-flight guest work and retire capture.

`guest-ledger.ts` measures canonical PCM samples and commits the debit to the
host-home `guest-voice-usage.v1.sqlite` before dispatch. SQLite immediate transactions
prevent concurrent overspend; restart, sign-out and reconnection do not replenish it.
Only advancing to a later UTC day refills it. Clock rollback, corrupt/linked storage
and storage failures fail closed. Submitted audio counts on failure/cancellation.
The ledger contains only day/sample totals, never audio, transcripts or credentials.
This is local product accounting, not tamper-proof metering against the OS owner
who can deliberately remove/change their installation's data or clock.

One guest request runs at a time, with the existing 120-second audio bound, a
45-second request deadline and a host-wide 20-request burst replenished at one per
three seconds. These controls cover all authorized clients; no shared cloud budget
is spent, so new anonymous service/network-wide billing limits are unnecessary.
The existing project/device checks still gate every voice operation. The final
accepted transcript precedes publishing exhaustion.

The speech runtime retains only configured/enabled local dictation alongside its
managed input override; explicit disablement and configured provider choices are
not silently replaced. `server/speech/index.ts` exposes a narrow local adapter that
reuses the existing worker and PCM resampler, closes late startup sessions and
sanitizes native failures. Missing local models/configuration remains unavailable.
Capability version 1 gains `usage.tier=guest`; older clients fail closed on that
unknown tier. Existing Free/Pro messages retain their shape. Cloud lease schemas
and service responses explicitly reject guest authority. Rebuild both host and
clients to use signed-out voice.

See [source and native-fixture evidence](../../../../../../../docs/implementation/signed-out-voice-20260914.md).

`index.ts` exports the runtime and local-owner router. The runtime receives an
injected fixed Supabase transport, holds short-lived voice credentials in memory,
and supplies the existing STT session with bounded transcription. It never
receives an account JWT or the shared Groq key. Local TTS, VAD and coding providers
retain their existing owners.

Trusted desktop Account renews its exact owned billing host admission, requests a
voice lease, and installs it through local IPC. Bootstrap checks local-owner
authority before JSON parsing; loopback TCP is denied. Installs are checked with
the service before activation. Public capabilities contain usage only.

A headless host has no Electron main, so `headless-sync.ts` mints the same lease
in-process from the account session the `features/host-presence/host-account` refresher holds
(`createHeadlessManagedVoiceSync`). It is mounted only when the operator configured a
host account (`AMBLE_HOST_ACCOUNT_*`), mints through the service's `/lease` route with
the account bearer and public key, installs with `runtime.install` (which re-checks the
lease against `/status`), re-mints at roughly half of the short service lease, and
revokes on session change, sign-out and shutdown. The employee bearer stays in the
daemon process; the service still decides Free versus Pro from the verified account,
host and paid term, so a headless host cannot grant itself the Pro allowance.

Hosted voice is pooled across the account's hosts/devices: Free has 300 billed seconds,
Pro has 3,600 billed seconds and AI/business has 18,000 billed seconds per UTC
day, resetting at 00:00 UTC. A provider request reserves the greater of measured
PCM duration and ten seconds, matching Groq's billing minimum. A clip must fit in
the remaining allowance; the technical maximum remains 120 seconds.
The authoritative `features/account-billing/entitlements/tier-limits.ts` table and
`supabase/hosted-allowances-20261005.sql` mirror these hosted limits. The local guest ledger
keeps its separate five-minute allowance and spends no shared cloud budget.
The paid SQL sample bound and optional daily reporting schema support five hours;
strict-v1 usage remains unchanged. Older clients/hosts can ignore the larger daily
sibling while cloud admission still enforces the ledger. See protocol beta.107
compatibility notes; installed mixed-release qualification remains separate.
The service measures canonical mono PCM16 WAV at 24 kHz; client duration and tier
claims are not authoritative. Audio reserved but never dispatched refunds its
exact billed hold. Once dispatched, the hold counts even when cancellation or an
uncertain provider failure prevents returning text. No automatic retry occurs.
Historical daily usage is preserved on migration; an account already above the
new cap cannot reserve more until the next UTC day. The strict v1 object and
`ambleVoiceDaily` sibling retain their existing wire shape.
See [implementation and rollout](../../../../../../../docs/implementation/hosted-usage-limits-20261004.md).

Status polling and wall/monotonic expiry stop stale authority. Account/host changes,
revocation and disposal abort requests and retire every affected voice session.
Same-owner/host renewal permits submitted requests on the predecessor only through
its original expiry. A final accepted transcript is delivered before publishing
quota exhaustion; existing dictation can finish, but no additional audio is admitted.

The managed adapter bounds queued PCM and suppresses debug audio/transcript logging.
It does not add project, pairing, terminal or device permission. All incoming voice
RPC paths retain those existing checks and additionally require live voice access.

## Service configuration and deployment

Apply `supabase/managed-voice.sql` after the existing account, billing, deletion,
mobile subscription and account-access migrations, preserving their live contents.
Deploy `supabase/functions/amble-voice/index.js` with its `_shared/managed-voice.mjs`
dependency. The gateway uses `verify_jwt=false` because scoped voice bearers are
not account JWTs; the handler independently authenticates every route before audio.
Required server configuration is `SUPABASE_URL`, `SUPABASE_ANON_KEY` (or supported
publishable key), `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`, and explicit
`AMBLE_VOICE_ENABLED=true`. Never ship secret keys in app configuration.

`POST /lease` and `/revoke` use the existing account JWT and exact host/lease ID.
`POST /status` and `/audio/transcriptions` use the issued voice bearer. Missing
configuration fails closed. A deployed function does not establish live host
admission, Pro licensing, reviewer access, or installed-device acceptance.

See [implementation and evidence](../../../../../../../plans/managed-voice/plan.md)
and the [store master guide](../../../../../../../docs/releases/mobile-store-master-guide.md).

## Guest ledger diagnostics (2026-09-17)

`createGuestVoiceRuntime` takes an optional logger and records one typed reason per
code when guest input cannot run: `VOICE_LEDGER_UNAVAILABLE` when the SQLite ledger
does not open, and `VOICE_LOCAL_INPUT_UNAVAILABLE` when no local dictation provider
is ready. The first refresh runs before speech reconciliation and is not logged, so
startup ordering does not read as a fault. The capability itself stays
`VOICE_UNAVAILABLE`; only the code is logged, never a path, credential or transcript.

`guest-runtime.test.ts` (11, including the ledger-failure case) passes, and server and
app typecheck pass.
