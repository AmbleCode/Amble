# Shared chat: what a share allows and forbids

Amble lends one chat to another person through one link. This page is the written contract.
Each rule has a name (`SL-4`, `SC-U1`). The tests carry the rule name in their title, so a failing
test says which promise broke. Search the repository for a rule name to find its tests.

Code: `app/packages/server/src/features/conversations/workspace-share/`. Design notes: that
folder's `README.md`. The app's panel is `features/conversations/workspace-share/share-panel.tsx`.
It is the body of the Share popover in the workspace header and of the bottom sheet on a phone
(`invite-sheet.tsx` wraps it, and the chat's "Share this chat" menu row opens it).

## The Share popover

Share is the one place a chat's sharing is managed. From the top: the lifetime choice (before a
link exists) or the link with a Copy button (after), **Who has access** (the link's level, the
owner, and each connected computer or name with the link's level, then Renew and Stop sharing),
the notice about what the link allows, two rows to reach apps and exports and the chats shared
with you, and a footer with the sharing settings and **Create link** / **Copy link**. Amble
invites by link only; there is no email invite. The link is shown once, so after a reload Copy
link stays disabled until sharing is stopped and a new link is made.

## One Share button, two kinds of link

The person presses Share on a chat and chooses, in one dialog:

|            | View only (default)                                                | Can send messages                                  |
| ---------- | ------------------------------------------------------------------ | -------------------------------------------------- |
| Can read   | The chat's whole history, live                                     | The chat's whole history, live                     |
| Can write  | Nothing. Rename themself, leave                                    | Messages to that chat's agent only                 |
| Approvals  | Cannot answer or dismiss any                                       | Cannot answer. Only the person's own app can allow |
| Settings   | Cannot change any                                                  | Cannot change any                                  |
| Lasts      | 1 hour, 1 day or 7 days (default), never longer                    | The same                                           |
| Ends early | Revoke, tab closed anywhere, chat or workspace archived or deleted | The same                                           |

Both kinds use the same link (`amble://shared-chat#...`), the same expiry and the same limits. The
person chooses; the computer enforces. The dialog only asks.

The link that can send is the building block for shared workspaces and Teams later. Its rules are
written so a Team share can keep them unchanged.

> The older "chat code" (CC-1 to CC-8: an agent reads a text copy of a chat with
> `read_shared_chat`) is **retired**. View only replaces it for people. Its rules are listed at the
> end for the record. Nothing new relies on them.

## Shared chat link: a person in one chat

A link is `amble://shared-chat#…` and carries the share id, a 43-character secret and the
routes to the computer. The computer stores only a digest of the secret.

What a guest can see:

- **SL-1 One chat only.** A guest sees the shared chat's history and live rows, the chat's title,
  the workspace's name, the sharing computer's display name when the computer sends it, whether
  the agent is working or waiting, and the names of the people connected. Credentials and
  secret-looking search matches are masked or withheld before content is sent; this is best-effort
  pattern redaction, so the dialog still warns that history may contain secrets. Nothing from any
  other chat, file, terminal, setting, computer or project is sent, and a row from another chat is
  never passed on.

What a guest can do:

- **SL-2 Send messages, nothing else.** On a link that can send, a guest may send text to the
  shared chat's agent, and rename themself. The guest connection offers exactly four actions:
  start, send a message, rename, leave. There is no operation for anything else, so none can be
  asked for. (View only: see SL-13.)
- **SL-3 Settings are the person's.** A guest cannot change the permission mode, model, thinking
  level, provider or account, and cannot pick which chat the message goes to. Fields for these in
  a message are refused and the connection is closed.
- **SL-4 Only the person approves.** A command or permission the agent asks for is allowed only
  by the owner's own app, answering as a person. A guest cannot allow it, and an agent, the
  command line or another computer's app answering with the owner's connection cannot either.
  Anyone may refuse. While a request waits, guest messages are held back so they cannot dismiss
  it.
- **SL-5 No reach into the computer.** A guest connection never becomes a daemon session. Files,
  terminals, daemon requests, owner admission and preview links all close the connection.
- **SL-6 Messages are attributed to the guest.** Every guest message reaches the agent inside a
  wrapper that says a guest sent it and that they are not the owner. The guest's name and text
  are escaped, so they cannot close the wrapper, open another, or pose as the owner. The names
  `Host`, `You`, `Owner` and `Agent` cannot be taken. Guests cannot start a message with a command or pose as a
  note from the computer.

When it ends:

- **SL-7 Revoke cuts off at once.** Revoking disconnects every guest, stops their running work,
  and refuses any message still on its way. Nothing is sent to a guest after the share ends,
  even before the end is noticed.
- **SL-8 Expiry cuts off at once.** A link ends when its lifetime (SL-14) is over, counted from when it was made or last renewed. A
  link that ended cannot be joined again, with the right secret or not.
- **SL-9 The chat decides too.** Closing the chat's tab on any device, archiving the chat or its
  workspace, deleting it, or making it a Bot's or service's chat ends the share. A Bot's,
  service's or another computer's chat is never shared.
- **SL-10 One link, one chat, one computer.** A link's secret opens only its own share. Link A
  cannot be used for link B or for another chat. Another computer does not know the share id.
  A wrong secret and an unknown link give the same answer, and twenty wrong secrets shut a link
  down.
- **SL-11 A link is not single-use.** Anyone holding the link joins, up to eight at a time, as
  often as they like, until it ends. Single-use applies to pairing codes, not to this link. The
  person is told it works this way before the link is made.
- **SL-12 Only the person makes and ends links.** Creating, renewing, listing and revoking are
  owner requests. A guest has no way to do them. If the saved record cannot be read, nobody is
  let in.

- **SL-13 View only is enforced by the computer.** A view-only guest can read, rename themself
  and leave, and nothing else. The computer checks the link's mode itself: a message from a
  view-only guest is refused and the connection is closed, whatever the app shows. The check is
  made again, against the saved link, at the moment of sending. It sends no message, answers or
  dismisses no approval, changes no setting, and cannot read more than SL-1 allows. SL-7 to SL-12
  apply unchanged. A saved link from before view only existed, and a request that does not name a
  mode, make a link that can send, as before. An app that cannot be sure the computer enforces
  view only does not offer it.
- **SL-14 The person picks the lifetime; the computer bounds it.** A link lasts 1 hour, 1 day or
  7 days. Any other request is rounded into that range (never shorter than 1 hour, never longer
  than 7 days, never unlimited). Renewing gives the same length again.

- **SL-15 Sharing needs the person's paid plan.** A computer without a verified paid lease makes,
  renews and serves no link, over the local network or the relay. When the plan ends, guests are
  disconnected and their running work is stopped. The link itself is kept: it works again if the
  plan returns before it expires. The guest needs no account or plan, and gains no relay access
  beyond this one chat.
- **SL-16 A guest's message runs without Amble's tools.** While it is being worked on, the chat's
  agent cannot use this computer's Amble tools, which reach other chats, terminals and connected
  services. On a link that can send, the agent can still run commands in its permission mode, so
  only view only is a limit on what a person can reach.

## Joining

- **SC-U1 A new person is not shown "Join a shared chat" in Add computer.** The choice appears
  once a computer is connected or a shared chat is already saved. A pasted shared-chat link still
  works from "Paste pairing link", so a person who was sent a link can always join.

- **SC-G0 There is no separate Shared chat page.** Joining and the list of joined chats are in
  Shared with you on the Shared page (`/viewer`, also the sidebar's Shared entry). Owners can
  open their original chat and stop a live share under Shared by you. The chat’s Share panel
  still creates and copies the invitation and manages its lifetime. The old `/settings/shared-chats` address and the
  `/shared-chat` address with no chat redirect to that page, and a pasted
  shared-chat link opens the join dialog there with the link filled in. `/shared-chat?chat=<id>`
  still shows that one chat.
- **SC-G1 A joined chat is listed under Shared.** It has a row in the sidebar's Shared group and
  opens on the standard chat screen. It is a view in the guest's app: no workspace, folder or
  daemon session is made on either computer, so SL-5 is unchanged.
- **SC-G2 An ended share leaves by itself.** At expiry or revocation the row closes and the saved
  link is deleted. A link revoked while the app was closed is deleted at the next start, when the
  computer answers. A link past its end is deleted unless the computer says it was renewed.
- **SC-G3 An unsent message is not dropped silently.** The guest is warned before the end and is
  offered the text to copy after it.

## Where each rule is proved

Paths are under `packages/server/src/features/conversations/workspace-share/` unless noted.
`spec-contract.test.ts` names each rule in a `describe` title; the older files prove the same
rules in more depth.

| Rule                         | Tests                                                                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| SL-1, SL-2, SL-3, SL-5, SL-6 | `spec-contract.test.ts`, `door.test.ts` (crafted messages), `service.test.ts`, `collab/guest-projection.test.ts` (redaction)                |
| SL-4                         | `host-enforcement.test.ts` (the real agent manager: "lets only the Owner allow a command"), `owner-answer.test.ts`, `spec-contract.test.ts` |
| SL-7, SL-8, SL-9             | `spec-contract.test.ts`, `service.test.ts` ("ending"), `host-enforcement.test.ts`                                                           |
| SL-10, SL-11, SL-12          | `spec-contract.test.ts`, `service.test.ts` ("joining", "saved record")                                                                      |
| SL-13, SL-14                 | `spec-contract.test.ts` ("SL-13 View only", "SL-14 ..."); app: `invite-sheet.test.tsx`, `invite-model.test.ts`, `guest.test.ts`             |
| SL-15, SL-16                 | `paid-plan.test.ts`; `server/agent/tools/paseo-tools-registration.test.ts` for the tool refusal                                             |
| SC-G1, SC-G2, SC-G3          | `packages/app/src/features/conversations/workspace-share/live-chats.test.ts`                                                                |
| SC-G0                        | `packages/app/src/features/conversations/workspace-share/guest-screen.test.tsx`                                                             |
| SC-U1                        | `packages/app/src/hosts/add-host/index.test.tsx`                                                                                            |

## Compatibility

All additions are optional fields. An older app talking to a newer computer sees a link that can
send unless it asks otherwise; a view-only guest on an older app is shown a composer, but the
computer refuses and closes the connection if it tries to send. A newer app asks for view only
only when the computer says (`workspaceShareViewOnly`) that it enforces it, and revokes at once
any link it made that did not come back as view only. The welcome's `computerName` is optional;
an older computer omits it and the app shows the source without a device name.

## Retired: the chat code

CC-1 to CC-8 described a read-only text copy of one chat that another chat's agent read with
`read_shared_chat`. They are removed along with the feature. They are kept here only so older
tests and notes can be read: CC-1 read only; CC-2 one code, one chat; CC-3 only conversation
text; CC-4 stops quietly; CC-5 only the owning chat revokes; CC-6 host-only codes stay on their
computer; CC-7 guessing limited; CC-8 hosted codes are snapshots.
