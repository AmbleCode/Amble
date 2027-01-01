# Amble permissions

One switch over what Amble adds on top of upstream Paseo. Off is the default (ADR-0487): the
owner's own agents, Bots included, then have the restrictions Paseo has. Only the person at this
computer changes it, over the local route `/api/amble-permissions`. Saved choices stay and apply
again when it is turned on.

Off sets aside, per gate:

- browser press cards and the dangerous-command checks;
- the repeated-call prompt after a restart and the Publish change card;
- per-tool deny and ask rules, pre-approved-only chats, per-agent connector switches, the sandbox,
  the monthly spend limit and the task time limit;
- the computer-use app list and per-Bot desktop switch;
- the agent-protection switches Paseo has no counterpart for, and helper and schedule mode ceilings;
- Bot connection and computer cards and rules, schedule floors, hand-off rules, Bot change
  approvals, raw browser tools for Bots, and skill and learning proposal approval.

Not set aside, because it limits what someone else can do: shared chats, limited devices, team
members, and any chat such a sender, a chat app or a connected service has written into
(`outside-steering.ts`, kept on disk until the owner writes to that chat while it is idle).

Cards that are how a feature gets its input (stored keys, saved logins, checkout details, secure
key entry) still appear.
