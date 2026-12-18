# Bot canonical timeline cards

Public entry: `index.ts`. `BotsTimelineToolRow` composes the existing canonical
tool details and Conversation MCP owner; it never replaces their controls.
Ordinary, hidden and read-only tool rows do not load Bot data. Recognized Bot
tools load the existing device repository only after its current access gate.

Computer results use actual canonical action state and snapshot/PNG output.
Opening a computer rechecks the exact local host/workspace/agent link and saved
specialist source, then names that specialist and conversation in the Bot route.
The existing viewer and current host permissions remain authoritative. Rendering
a result creates no browser grant, stream or polling request.

Page cards parse the actual strict `BotPagesResultSchema`, including committed
create/edit receipts and approved saved reviews. Pending/invalid/unrelated output
is never labeled saved. Explicit Open reads the exact current host page and its
bounded parent chain through `host-pages`, imports with the existing
`importHostPages` conflict owner, flushes the device save, then opens the exact
page. Deleted, cross-target, changed-host, unavailable and conflicting device
drafts refuse navigation. Opening performs no host write or provider call.

A learning proposal card draws under the Bot's own `propose_bot_learning` result
(`botsLearningProposal`). It shows the proposed title, whether it is still waiting,
approved or declined, and — under "View changes" — a bounded line diff of the
proposal against the record it would change (`proposal-diff.ts`): a new memory or
skill is all additions, a memory proposal with an existing record of the same title
shows the lines it replaces. Expanded, it re-reads the same host snapshot the
knowledge panel uses, so a decision made since the call is drawn as decided; the
card itself has no approve, apply, publish or install path. "Review" is a link to
that Bot's existing Memory and skills place. A host without Bots knowledge, a
read-only transcript and another conversation's proposal draw nothing.
