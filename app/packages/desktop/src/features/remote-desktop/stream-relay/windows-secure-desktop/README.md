# Owner desktop service on Windows

**Candidate only; privileged delivery is blocked.** The helper is excluded from
production packaging/installation. Current Amble enables RunAsNode and Node options
for its CLI/providers, so a valid signed parent image cannot attest an owner
session. `caller-policy.h` and native install/start/admission reject that runtime.
An independently reviewed hardened caller or service-verifiable owner proof is
required before packaging. Preserve existing CLI/provider behavior.

Public entry: `index.ts`. Called only by the capture factory for host-derived
owner authority on an exactly resolved whole-screen target. Developers,
viewers and app sources never open this path. Owner view grants receive frames
but cannot inject input. Existing desktop policy, attachment, peer readiness,
topology, lock and revocation remain authoritative.

`service.cpp` builds one signed executable with fixed service, client proxy,
worker and installer operations. The administrator-approved all-users installer
would register it under protected Program Files after qualification. The proxy validates the SCM process,
SYSTEM identity and exact service image; the service validates its exact signed
proxy and protected signed Amble parent in the same interactive OS session. Pipes
reject network clients. A SYSTEM-only bootstrap duplicates the admitted pipe
into a session worker; workers are owned by a kill-on-close job.

The worker accepts a bounded exact-monitor hello and fixed-size input records.
It captures only the Windows `Winlogon` desktop while WTS reports the session
unlocked; Windows login/lock desktops are denied. Monitor identity and lock state
are checked before outgoing frames and input. The control flag, fresh acknowledged
frame and private OS-session input lease prevent view input, blind input and
another owner's release of held keys/buttons. Normal capture remains Electron;
no UAC policy edit, arbitrary process launch, shell or remote listener is exposed.

`transport.ts` validates local framing before allocation. `index.ts` bounds
delivery and owns pipe disposal. `client.ts` runs the signed proxy without
elevation. Unsigned, portable and per-user installs keep ordinary capture.
The capture factory owns session cleanup and sender switching; the daemon owns
remote authority. Media remains the existing WebRTC track, including retained
normal-session audio.

Tests cover protocol bounds, authority, view/lock/freshness denials, lifecycle
and real Chromium sender transitions. Caller-policy tests also reject the actual
development Electron runtime and malformed/unsafe fuse wires. Native x64 compilation is separate from
signed installed acceptance. See the [verification record](../../../../../../../docs/implementation/owner-windows-uac-20261007.md).
