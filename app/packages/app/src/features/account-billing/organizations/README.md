# Teams

The **Team** section in Settings > Account: create or join a team, invite people, set roles and
remove them. The app says "Team"; code and the account service say "organization", because `team`
already names Share app groups (`protocol/src/team-access.ts`) and the Teams plugin's People tasks
(`teams-people`). Share app groups are about devices and apps. People tasks have no member list of
their own: they read this team's members.

**A team grants no access.** It is a list of people kept by the account service. What a person can
reach is chosen on each computer by its owner (`computer-sharing.tsx`) and enforced there
([team member access](../../../../../server/src/features/pairing/team-member-access/README.md)).
Only chats can be granted today.

| File                   | Owns                                                              |
| ---------------------- | ----------------------------------------------------------------- |
| `team-section.tsx`     | The screen                                                        |
| `use-team.ts`          | One account's loaded team and its changes                         |
| `computer-sharing.tsx` | The owner shares a computer and picks each person's chats         |
| `team-computers.tsx`   | A teammate opens a shared computer                                |
| `team-session.ts`      | The teammate's connection and lease renewal                       |
| `team-proof.ts`        | Asks the account service to vouch for this account once           |
| `policy.ts`            | Which controls to offer, and the words for each refusal           |
| `transport.ts`         | Desktop IPC (`lyre:account:organizations`) or the account service |

Wire shapes and codes: `protocol/src/account-organizations.ts`. The service decides every request;
the screen only hides what would be refused.

The section renders nothing until the service answers once, so it stays hidden where the service
does not offer teams. A timed-out change has an unknown result: nothing retries on its own, and
creating a team or an invitation again reuses the same ids.

**Invitations.** One single-use link (`/join#member=…`): the team code and, when made from a shared
computer, where to find it (`invite.tsx`, `invite-store.ts`). It lasts 7 days with an email, 24
hours without; the service keeps only a hash of the code and sends no email. Opening it only shows a
review. Accepting joins the team and nothing else: the computer's owner then taps **Give access**,
with what they meant to offer filled in. A code from an older app is still accepted.

**Words.** **Viewer** reads chats, **Collaborator** also sends. The same sharing card is on each
computer's Devices page (`computer-team.tsx`), and a chat's Share opens it with that project ticked
(`share-entry.ts`). Plugin access is not offered until a computer can enforce it (ADR-0476).
