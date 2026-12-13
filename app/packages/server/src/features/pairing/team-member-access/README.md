# Team member access

Which teammate may reach what on this computer. `team` alone already names Share app groups
(`protocol/src/team-access.ts`); this is the Team of [Settings > Account](../../../../../app/src/features/account-billing/organizations/README.md).

**Team is off.** The account service holds one switch, off by default. While it is off the
service refuses everything about teams, and this computer refuses to link a team or give anyone
access (`TEAM_ACCESS_OFF`). Removing access always works. Personal shared chats, pairing and Share
app do not depend on it.

**Only chats can be granted.** Apps, developer, remote desktop and Bots have switches in the
record and no door or screen, so nothing can turn them on. A switch appears in the app only once
something enforces it.

A teammate connects on the encrypted LAN or relay admission door with `amble.team-member.*`
frames and never gets a daemon session. Opening a chat makes an in-memory shared-chat share
([workspace share](../../conversations/workspace-share/README.md)) that ends with the connection,
the grant or the lease, which also stops the turns that person started. Messages are labelled with
the name the owner saw, not one the teammate's app sends.

| File           | Owns                                                                    |
| -------------- | ----------------------------------------------------------------------- |
| `grant.ts`     | The switches, presets, and whether a grant allows one operation         |
| `store.ts`     | The shared team, grants and activity log, in the pairing SQLite file    |
| `admission.ts` | Single-use challenges, proofs, the membership lease and ending sessions |
| `door.ts`      | A teammate's connection                                                 |
| `owner.ts`     | The owner's requests (`team.member_access.request`, `access.manage`)    |
| `compose.ts`   | Joins the above to this computer's chats and routes                     |

## Rules for the remaining switches

- Only the computer owner's own request may call `link`, `unlink` or `setGrant`.
- Call `unlink` when the owner signs out or changes account.
- Ask `allows` for every operation, and close sockets, streams, downloads, turns, queued
  messages, schedules and terminals opened for a person when their `signal` aborts.
- A teammate never gets a normal daemon session except with `developer`, and then never
  `access.manage`, `daemon.manage` or `workspace.manage`.
- Show a switch in the app only once something enforces it.

## What is and is not a limit

`developer`, chat `send`, app `run`, desktop `control` and any Bot level let a person run code as
the computer's user, so they could edit these records. They are trust levels, not a sandbox.

## What the account service must do

`TeamProofVerifier` redeems a proof the teammate's app asked for with purpose
`team-member-admission`, bound to this host, its key, the team and one challenge. It must answer
only while the person is a member and the team's plan is paid. The SQL and the
`amble-team-access` function are written in the private repository and **not applied**, so until
they are, every teammate is refused.
