# Host wake (online sync owner)

Owner of the Wake-on-LAN wire contract and effective caller wake permission. The
host **does not send** the magic packet: it is asleep when a wake is needed. This
feature only exposes, while the host is online and signed in, the caller's own
permission and the host's discovered wake adapters for the client to cache.

The client is the sender
(`packages/app/src/features/host-presence/host-wake` + `packages/app/modules/amble-wake`): it
broadcasts from its own LAN, then retries the connection.

## Ownership

`index.ts` is the public entry. The feature owns:

- `targets.ts` — discovery of the host's local wake adapters (MAC + subnet broadcast +
  host address), dropping obvious virtual/overlay adapters and APIPA autoconfiguration and
  ranking physical adapters first.
- `policy.ts` — the per-device `HostWakePolicy`, default off and isolated per device.
- `contract.ts` — the wake target/grant shapes, the denial codes (including the
  reused `ACCOUNT_AUTH_REQUIRED`), the `HostWakeHostAccount` port and the 102-byte
  magic packet builder used for target validation.
- `service.ts` — `createHostWake`, which composes host sign-in + policy + discovery
  into `grant(deviceId)`.
- `config-compatibility.ts` — strips only `remoteAccess.wake` from config replies
  unless requested. Config pushes project independently per source using the
  `host_wake_policy` client capability.

There is intentionally no `sender.ts`. The host-side UDP send path was removed
because a sleeping host cannot transmit.

## Behavior

- `grant(deviceId)` denies in order: the host is not signed in
  (`ACCOUNT_AUTH_REQUIRED`), the device is not allowed (`WAKE_PERMISSION_DENIED`),
  or the host has no wake adapter (`WAKE_UNAVAILABLE`). Otherwise it returns
  `{ ok: true, grant: { allowed: true, targets } }`.
- A device never sees another device's permission. Pairing does not imply wake.
- Bootstrap injects `RemoteAccess.wakeAllowed` with live daemon config on every
  request. An explicit `features.remoteAccess.wake` rule overrides legacy flags;
  disabled denies all roles, Owner admits live Owners, and Developer admits live
  Owners and Developers. Unknown/revoked principals and App-only users are denied.
  Absent rules preserve legacy flags, default off.
- The Owner changes this rule in Overview's **Who can wake this computer?**
  selector. Sign-in alone grants no wake access, and switching the client's
  Guided/Developer presentation does not change its paired access role.
- Developer grant sync is the narrow host exception in ADR-0052, with matching
  source-bound replies and revocation. It grants no settings authority.
- The grant is issued only while both ends are signed in; an unauthenticated host
  call is denied.

## Composition

Construct the policy at the host boundary, wire host sign-in to the existing
account host binding, and inject them:

```ts
const policy = new HostWakePolicy();
const binding = createAccountHostBinding(/* ... */);
const wake = createHostWake({
  policy,
  hostAccount: { signedIn: () => binding.currentBinding() !== null },
});
```

Do not keep a second account store and do not construct a sender here.

## Limits

Source tests cover packet construction, discovery filtering, per-device isolation
and default-off, the host-signed-in gate and the target validation with an injected
discovery. Real adapter wake behavior requires hardware that supports Wake-on-LAN
and a client on the host's LAN; it is not established by these tests.
