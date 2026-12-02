---
name: peer-coordination
description: Coordinate two computers that work on the same repository. Use when the user asks to see where another of their computers is working, to lease file or region claims, or to inspect the peer audit trail. Tools operate on this daemon's local peer state only; coordination is default-off and connection-gated, and there is no cross-host transport yet.
---

# Peer coordination

Peer coordination lets two hosts that work on the same repository see each other's presence and lease advisory path claims. It is default-off on both hosts and fails closed.

## Before you use a tool

- Confirm the feature is on. The daemon advertises `server_info.features.peerCoordination` only while the interim `PASEO_PEER_COORDINATION=1` gate is on.
- Connections are bilateral and user-managed. There is no invite code: someone connects two computers from the app's Peer coordination settings, and each computer accepts its own notification. Only a `connected` record on this host authorizes anything.
- There is no cross-host transport yet. These tools read and mutate THIS daemon's local state only; connections are established through the app, which is connected to both hosts.
- Connecting is host-level and potentially dangerous: connected computers let each other's agents act without further prompts. Only connect computers you control.

## Tools

- `peer_audit_list` — read the local append-only peer audit trail, including denials.
- `peer_claim_acquire` / `peer_claim_renew` / `peer_claim_release` / `peer_claim_list` — lease, renew, release, and list advisory repo/branch path claims under `coordinate.claim` connection consent.

## Rules

- Never guess a repo key. Claims match on the canonical forge host plus owner/name and the branch.
- Claims are advisory across hosts and enforceable locally: an agent cannot be created on a worktree or branch that another peer currently claims.
- Never send file contents, diffs, prompts, terminal output, or credentials through a peer tool. The peer channel carries coordination metadata only.
