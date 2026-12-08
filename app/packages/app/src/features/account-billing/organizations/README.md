# Teams

The **Team** section in Settings > Account: create or join a team, invite people, set roles and
remove them. The app says "Team"; code and the account service say "organization", because `team`
already names Share app groups (`protocol/src/team-access.ts`) and the Teams plugin's People tasks
(`teams-people`). The three are unrelated.

**A team grants no access.** It is a list of people kept by the account service. No daemon reads it,
and nothing here changes a pairing, a Viewer, a shared chat or any permission on a computer.

| File               | Owns                                                              |
| ------------------ | ----------------------------------------------------------------- |
| `team-section.tsx` | The screen                                                        |
| `use-team.ts`      | One account's loaded team and its changes                         |
| `policy.ts`        | Which controls to offer, and the words for each refusal           |
| `transport.ts`     | Desktop IPC (`lyre:account:organizations`) or the account service |

Wire shapes and codes: `protocol/src/account-organizations.ts`. The service decides every request;
the screen only hides what would be refused.

The section renders nothing until the service answers once, so it stays hidden where the service
does not offer teams. Invitations are codes the inviter copies; the service keeps only a hash and
sends no email. A timed-out change has an unknown result: nothing retries on its own, and creating a
team or an invitation again reuses the same ids.
