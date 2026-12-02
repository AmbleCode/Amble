# Public service links

Host-owned grants for workspace service aliases. `PublicLinkStore` persists grants in a private file under the daemon home. The owner route is available only over local IPC; the service proxy checks grants before HTTP forwarding and WebSocket upgrades. The public URL carries a single-use redemption secret, then redirects to the clean alias with an HttpOnly cookie. Revocation destroys tracked upgraded sockets.

Each Enable or Copy invitation expires after five minutes, persisted independently
of the owner's selected service-access expiry. Redemption after that deadline is
denied; accepted cookies keep working until service expiry or Stop. Copy creates a
new single-use invitation without changing accepted access. Older records without
an invitation timestamp retain access but require Copy to issue a dated invitation.
