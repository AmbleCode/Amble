# Amble permissions

One switch over the checks Amble adds on top of upstream Paseo. Off is the default (ADR-0487).
Only the person at this computer changes it, over the local route `/api/amble-permissions`.

Off leaves out, for the owner's own agents only:

- browser press cards, payments, passwords and codes included (`browser-access/press-guard`);
- the dangerous-command checks (card annotation, Claude hook, OpenCode auto-accept exception);
- the Claude prompt for a call repeated after a restart;
- the Publish assistant's change card.

`own-agent.ts` decides whose agent it is. Bots, shared chats, limited devices' requests, team
members' chats and anything started from one of those keep every check. Device, team, sharing,
relay, account and stored-secret protections, limits the owner set (tool rules, pre-approved
chats, sandbox, spend cap) and the per-app desktop card do not depend on this switch.
