# Amble permissions

One switch over what Amble adds on top of upstream Paseo. Off is the default (ADR-0487): the
owner's own agents, Bots included, then have the restrictions Paseo has. Only the person at this
computer changes it, over the local route `/api/amble-permissions`. Saved choices stay and apply
again when it is turned on.

Off sets aside, per gate:

- browser press cards (except payment, below) and the dangerous-command checks;
- the repeated-call prompt after a restart and the Publish change card;
- per-tool deny and ask rules, pre-approved-only chats, per-agent connector switches, the sandbox,
  the monthly spend limit and the task time limit;
- the computer-use app list and per-Bot desktop switch, and the card for each action on Amble
  itself (letting agents control Amble stays its own switch, and nothing reaches Amble while
  somebody else's card is up);
- the agent-protection switches Paseo has no counterpart for, and helper and schedule mode ceilings;
- Bot connection and computer cards and rules, schedule floors, hand-off rules, Bot change
  approvals, raw browser tools for Bots, and skill and learning proposal approval;
- a Bot's isolation to its own connections, and the refusal to let it start other agents;
- the address guards: built-in browser floor (cloud metadata and the daemon's own ports), headless
  browser egress guard, MCP network admission and the filtered environment of stdio MCP servers;
- secret masking in what the owner's agents read back: Bot connection results, Bot browser logs and
  computer-use errors;
- hand-off depth, per-run, per-exchange, repeat, reply-to-asker and room @Name limits.

Not set aside (owner decision for 0.2.10): a browser press that pays or orders still asks, as it
does with the switch on, while the saved Payments setting is "Ask". That is a click, key, drop or
choice on a Pay or Place order control (words such as "Submit order" included), a button or form sent
on a page that takes a payment (a checkout filled from the vault included), an unreadable press on
such a page, and a Bot computer click whose words pay or order. A parent agent cannot allow the
browser card, and no agent can click in Amble or by remote desktop while a Bot's card waits. Typing,
scripts, uploads, connector tools, commands and desktop control that spend money are not asked about,
and a command can answer a card as the owner would.

Not set aside, because it limits what someone else can do: shared chats, limited devices, team
members, and any chat such a sender, a chat app or a connected service has written into
(`outside-steering.ts`, kept on disk until the owner writes to that chat while it is idle). The mark
follows what such a chat or device creates, schedules, queues, reports back or hands over
(`outside-work.ts`). A chat app Bot profile keeps its isolation. A paired device that is not the
owner's counts as a limited one here, whatever it may do.

Such a chat also starts and steers nothing on another of the owner's computers, which could not see
the mark: the host tools with a `serverId`, `cross_host_agent`, remote desktop are refused, and a
`work_computer_*` call makes that computer ask. A session is opened without Amble's limits only after
the same ownership check, and is reopened closed before a turn once the check stops passing.

Also unchanged: masking in logs, diagnostics, audit rows, exports, shared chats, chat apps, push
notifications and cloud uploads; stored keys, which agents use without seeing; cards that are how a
feature gets its input (stored keys, saved logins, checkout details, secure key entry); paid-plan
gating; and operator policy.
