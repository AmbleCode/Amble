# Space availability

Host-side policy helpers for **Available in all spaces / chosen spaces** and the account-default
with per-space exception rule inspired by Rakazo. This is a pure module; the storage, RPC and UI
wiring are not mounted yet.

## Semantics

- A new item starts available in **all spaces** (`allSpaces: true`).
- Narrowing clears `allSpaces` and keeps a deduplicated list of Space ids. At least one Space must
  remain selected; a removal that would empty the list is ignored and remains the caller's
  separate delete/disable action.
- Switching to all spaces keeps the previous selection so switching back restores it.
- `resolveSpaceDefault` returns a per-space override when present, otherwise the account default.
- `reachesOtherSpaces` lets a settings UI warn when an item is narrowed to Spaces other than the
  current one.

## Provenance

Adapted conceptually from Rakazo (`elie222/rakazo`, Apache-2.0). Implementation is original
Amble code; see root `NOTICE` and `legal/licenses/rakazo-Apache-2.0.txt`.
