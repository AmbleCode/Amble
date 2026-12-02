# Update notices

Amble asks someone to update only when updating would help.

- `useHostFeature` answers "no" both when a computer lacks a capability and when it has not
  answered yet. Never show an update notice from that alone: use `useHostOutdatedFor`, and pass
  the permission a capability is gated on. A gate that reports offline itself can use
  `useHostMayHaveFeature`.
- Offer a computer update only when it is older than the app (`isHostOlderThanApp`).
- A generic failure says what to retry, not "update".
- The client library throws a connection error, not "update", while it has no server information.
- Every capability a client gates on must be advertised by the host, or listed with a reason in
  `docs/architecture/amble-host-features.json`
  (`scripts/check-amble-host-features.mjs`).
