# Addressing and handing off from a composer

Public entry: `index.ts`. `@Name` in the message text and the "Delegate to…" target in a Bot's
message box are the same delivery: the person's own message, sent to the exact chat the target Bot
already has, through the host's ordinary person-to-agent request, so the host's permissions decide
what can be reached. A busy chat queues it. Neither grants anything, and text an agent or a tool
wrote never passes through here.

- `tags.ts` is the pure `@Name` parser; `delegate.ts` is the pure hand-off wording, target filter
  and refusal. Both are unit tested without React.
- `targets.ts` decides who may be tagged: this device's Bots, then the current chat's workers. A
  Bot's own composer never offers the Bot itself.
- `delegate-store.ts` keeps the chosen hand-off target per composer for this app session only.
  Sending clears it; a failed send keeps it, so the person's retry goes to the same Bot.
- `composer-tags.ts` is the one owner of Send and Queue for this area. It delivers tagged and
  handed-off messages with the composer's attachments, keeps the receipts, and refuses an empty
  message and a message that also names someone else with `@`. Attachments travel in the same
  host message request under the person's own authority; a target on another computer is refused
  them because the file stays on this computer's host.
- `delegate-control.tsx` is the pill and picker above the message box: each Bot with its one-line
  hand-off note (`Dot.handoffNote`), or that it has none yet. A Bot with no chat yet is still
  offered; choosing it opens its composer with the message ready, exactly as a single `@Name` does.
- `tag-receipts.tsx` shows what was sent — "Sent to …" for a tag, "Handed off to …" for a
  delegation — with a way to follow it.

`Dot.handoffNote` is optional and synced with the Bot's document. Older peers that do not
advertise `botHandoffNote` are sent the document without it, so the note then stays on the device
that wrote it; a host without Bots knowledge simply draws no picker.
