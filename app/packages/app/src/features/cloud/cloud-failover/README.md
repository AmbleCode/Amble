# Cloud failover

`index.ts` is the public entry. `CloudFailoverWatch` is mounted once in the main
app shell and reconnects the current main computer to the account's Amble Cloud
computer when that main computer becomes unreachable. It is a continuity watcher,
not a second connection manager or agent runtime.

## Behavior

- The selected main computer is the desktop built-in daemon when one exists, or
  the saved host currently open on a phone. A different manually selected remote
  host on desktop does not trigger failover.
- The host must be `offline` or `error` for 3 seconds. Connecting, online,
  password prompts and app-only routes never trigger it.
- It calls `runCloudFailover` with the existing account-scoped cloud control
  client. The orchestration lists the account's computers, reuses a running one,
  starts a stopped one with the current revision, polls until it is running and
  connection-ready, requests the existing connection offer and pairs that offer
  through `pairAccountHostOffer`.
- When the account has no computer it may create the one reviewed default, but only
  when the account already set a monthly spending limit. The control service still
  enforces entitlement, the allowance and the computer limit. It never stops,
  deletes, force-stops or changes a budget, and never silently accepts an owner
  invitation; an invitation opens the existing `PairLinkModal`.
- A successful result connects the paired host and opens its first ordinary
  workspace. If it has no workspace, it opens the host root. The navigation uses
  `remember: false` and marks the fallback host for the session, so other route
  observers cannot persist it as the person's last ordinary workspace; the next
  launch prefers local again.
- One attempt runs at a time. Failures cool down for 60 seconds. A successful
  cloud host is remembered for the session so it does not fail over cloud-to-cloud.
- The account's Cloud panel switch writes the shared `fallbackEnabled` preference.
  Turning the computer off sets it false; `runCloudFailover` refuses to start the
  computer in that state. An absent field on an older control service or record
  means enabled.

## Authority and privacy

The watcher uses the same account bearer and cloud control endpoint as the Cloud
panel. Desktop keeps the Main bridge and its Web Access gate; native/browser use
the configured HTTPS control endpoint. Host admission remains with the existing
pairing owner. The watcher gates `/shared-app` and `/preview`, never interrupts a
healthy session, and never logs tokens or invitation URLs. Failover itself does
not copy project files to the cloud computer; it starts with its existing contents.

## Return to the original computer

After a ready failover the watcher remembers the original `serverId` and the cloud
computer ID, and keeps watching that computer after navigation to cloud. When it is
online again, with no auth failure and on an ordinary route, the watcher makes one
return attempt per failover through `returnCloudFiles` (`cloud-workspaces/return.ts`):

- Gated on the source host's `cloudCheckpoints` and `cloudCheckpointSafeReturn`
  features. An older host gets no new request and reports unavailable.
- Requires the Cloud switch on and the same cloud computer still the running primary,
  checked before the attempt and again before each `return.sync` write.
- Uses only an existing live binding for each open workspace. It never binds,
  prepares, captures or obtains a grant, so after the ten-minute binding expires it
  reports unavailable.
- Uses `latest`, then `download` to require `manifest.parentRevision` to equal the
  source's last successful departure, then `return.sync`. The host applies only safe
  files. Local edits and conflicts stay for the existing Transfer work review.
- A workspace that has no departure is skipped as unchanged; it does not turn another
  workspace's real return into "unavailable".
- Never replays: the one attempt is the fence for an uncertain write. Navigation does
  not cancel it; unmount, account change or a restricted route does.

Toasts report returned, conflicts (local edits kept), unavailable or unknown.
Unchanged, disabled and cancelled are silent. Nothing reports files as in sync.

## Files

| File                                    | Responsibility                                                          |
| --------------------------------------- | ----------------------------------------------------------------------- |
| `contract.ts`                           | Bounded outcome, progress and dependency types                          |
| `model.ts`                              | List/start/poll/connection/offer orchestration and error mapping        |
| `decision.ts`                           | Grace, source-host, restricted-route, cooldown and return decisions     |
| `watcher.tsx`                           | App-wide trigger, toasts, pairing modal, connect, navigation and return |
| `index.ts`                              | Public entry                                                            |
| `*.test.ts`, `watcher.browser.test.tsx` | Orchestration, decision and watcher regressions                         |

## Verification boundary

The unit and browser fixtures use synthetic account responses and a fake host
store. They do not establish a live provider, production control endpoint,
installed desktop, physical phone, mixed peers, relay/LAN reachability or an
operator-idle-stopped computer actually restarting. Physical-device acceptance
must verify the account token, cloud entitlement, offer/invitation path,
connection, workspace opening and return to local. Safe return is checked only
against fixtures for the `latest`/`download`/`return.sync` replies; no real host
has applied a cloud bundle in these tests.
