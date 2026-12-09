# Shared chat: what each kind of share allows and forbids

Amble can lend one chat to someone else in two ways. This page is the written contract for both.
Each rule has a name (`CC-3`, `SL-4`, `SC-U1`). The tests carry the rule name in their title, so
a failing test says which promise broke. Search the repository for a rule name to find its tests.

Code: `app/packages/server/src/features/conversations/chat-share/` and
`.../workspace-share/`. Design notes: each folder's `README.md`.

## The two kinds

|            | Chat code (read-only)                             | Shared chat link (live)                                       |
| ---------- | ------------------------------------------------- | ------------------------------------------------------------- |
| Made by    | The person, from a chat's share menu              | The person, after accepting a warning                         |
| Used by    | Another **chat's agent**, with `read_shared_chat` | **A person**, in Amble, on any device                         |
| Can read   | The chat's user and assistant text                | The chat's whole history, live, including commands and output |
| Can write  | Never                                             | Messages to that chat's agent only                            |
| Lasts      | 15 minutes, 1 hour (default) or 4 hours           | 7 days, renewable by the person                               |
| Ends early | Revoke, archive, creator loses authority          | Revoke, tab closed anywhere, chat or workspace archived       |

There is no separate "view-only link for a person". A person who must not be able to write is
given a chat code to hand to their own agent, or no share at all. That is a product gap, not a
rule: see "Not built yet" at the end.

The shared chat link is the building block for shared workspaces and Teams later. The rules
below for it are written so a Team share can keep them unchanged.

## Chat code: read-only copy for an agent

- **CC-1 Read only.** A code gives text out and nothing in. Reading never writes to the shared
  chat's history, and the only tool is `read_shared_chat` with `{code}`. There is no tool to
  create, list or change a share, so an agent cannot publish its own history.
- **CC-2 One code, one chat.** A code returns the chat it was made for and touches no other chat.
  The code names no chat, and the tool refuses any extra input such as a chat id.
- **CC-3 Only conversation text.** The copy holds user and assistant text. Tool calls, tool
  output, reasoning, attachments, images and file paths are left out. Secrets are masked, control
  characters are removed, and the text cannot close its own wrapper. The copy is labelled as
  untrusted reference data.
- **CC-4 It stops when it should, and says nothing about why.** Expiry, revoke, archive, an
  unreadable chat and an unknown code all give the same answer (`CHAT_SHARE_UNAVAILABLE`).
- **CC-5 Only the owning chat revokes.** Another chat cannot revoke or list a share it did not
  make. When the creator's authority is withdrawn, their shares end.
- **CC-6 Host-only codes stay on their computer.** A host-only code is kept as a digest in that
  computer's memory. Presented to another computer, or after a restart, it is unknown.
- **CC-7 Guessing is limited.** Failed lookups are rate limited per reading agent and per
  computer, and reads per code are capped. Only a live agent may read.
- **CC-8 Hosted codes are snapshots.** A hosted code returns what the chat said when it was made;
  later messages are not visible. The service stores ciphertext only. A stored copy is treated as
  hostile when read.

## Shared chat link: a person in one chat

A link is `amble://shared-chat#…` and carries the share id, a 43-character secret and the
routes to the computer. The computer stores only a digest of the secret.

What a guest can see:

- **SL-1 One chat only.** A guest sees the shared chat's history and live rows, the chat's title,
  the workspace's name, whether the agent is working or waiting, and the names of the people
  connected. Nothing from any other chat, file, terminal, setting, computer or project is sent,
  and a row from another chat is never passed on.

What a guest can do:

- **SL-2 Send messages, nothing else.** A guest may send text to the shared chat's agent, and
  rename themself. The guest connection offers exactly four actions: start, send a message,
  rename, leave. There is no operation for anything else, so none can be asked for.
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
  `Host` and `You` cannot be taken. Guests cannot start a message with a command or pose as a
  note from the computer.

When it ends:

- **SL-7 Revoke cuts off at once.** Revoking disconnects every guest, stops their running work,
  and refuses any message still on its way. Nothing is sent to a guest after the share ends,
  even before the end is noticed.
- **SL-8 Expiry cuts off at once.** A link ends 7 days after it was made or last renewed. A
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

## Joining

- **SC-U1 A new person is not shown "Join a shared chat" in Add computer.** The choice appears
  once a computer is connected or a shared chat is already saved. A pasted shared-chat link still
  works from "Paste pairing link", so a person who was sent a link can always join.

## Where each rule is proved

Paths are under `packages/server/src/features/conversations/` unless noted. `spec-contract` files
name each rule in a `describe` title; the older files prove the same rules in more depth.

| Rule                         | Tests                                                                                                                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CC-1 to CC-3, CC-7           | `chat-share/chat-share.test.ts` ("scope: one code, one chat, read only", "shared transcript content", "read_shared_chat tool")                                                              |
| CC-4, CC-5, CC-6             | `chat-share/spec-contract.test.ts`, `chat-share/chat-share.test.ts`                                                                                                                         |
| CC-8                         | `chat-share/hosted.test.ts`                                                                                                                                                                 |
| SL-1, SL-2, SL-3, SL-5, SL-6 | `workspace-share/spec-contract.test.ts`, `workspace-share/door.test.ts` (crafted messages), `workspace-share/service.test.ts`                                                               |
| SL-4                         | `workspace-share/host-enforcement.test.ts` (the real agent manager: "lets only the Owner allow a command"), `workspace-share/owner-answer.test.ts`, `workspace-share/spec-contract.test.ts` |
| SL-7, SL-8, SL-9             | `workspace-share/spec-contract.test.ts`, `workspace-share/service.test.ts` ("ending"), `workspace-share/host-enforcement.test.ts`                                                           |
| SL-10, SL-11, SL-12          | `workspace-share/spec-contract.test.ts`, `workspace-share/service.test.ts` ("joining", "saved record")                                                                                      |
| SC-U1                        | `packages/app/src/hosts/add-host/index.test.tsx`                                                                                                                                            |

## Not built yet

- A view-only link for a person (read the chat, cannot send). Today a link always allows
  messages. A rule for it would be: a view-only guest gets SL-1 and none of SL-2.
- A Team share with a longer life and named members. It should keep SL-1 to SL-12 unchanged.
