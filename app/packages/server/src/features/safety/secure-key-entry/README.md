# Secure key entry

An agent calls `request_keys` with environment variable names. The person gets a card in the chat
with masked fields and the destination path. The host writes what they type to a dotenv file in
the chat's folder and tells the agent the names and the path.

## What keeps the value private

- **One way in.** A value arrives only as `updatedInput` on an `agent_permission_response` whose
  request id starts with `secure-keys:`. `service.ts` consumes every answer to such an id, whatever
  its state (pending, settled, issued before a restart), and replies with a constant. It never
  reaches the provider session, the response echo or the timeline.
- **No text derived from a value or from the file.** Results, prompts and failures are fixed
  strings and codes plus the requested names and the path. Errors are caught and not logged.
- **Only a person with write access answers.** The session supplies `mayEnterKeys`: file write
  access (inside a registered project for a limited device) or terminal access. Answering chats is
  not enough. Answers without `answeredBy: "person"`, from plugins, or from anyone but the Owner
  in a shared chat are refused and leave the card up. Chat apps never get an Allow button.
- **Nor can a limited device cause a card.** After a device without that access messages a chat,
  `request_keys` is refused there and in its subagents until someone with access messages it.
- **The destination.** `destination.ts` takes a dotenv file name inside the chat's folder, refuses
  any symbolic link or junction on the way and Amble's own state, checks again when the answer
  arrives, and writes by renaming a new file over the old one.

## What it does not do

The file is an ordinary file afterwards. An agent with file or shell access to the folder can read
it, and anything that shows the folder's files or diffs can show it. The tool description tells
the agent not to read it; that is guidance, not enforcement. The card says so when Git does not
ignore the file.

`daemon.test.ts` runs the whole path on a real daemon and searches logs, stored state and outbound
messages for the value. Keep it passing.

## Upstream

Adapted from [bb](https://github.com/get-bb/bb) at `feac1ee3f2bd688486932c96b30e91faefe5bd5f`,
`plugins/secrets/` (MIT, Copyright (c) 2026 Michael Yong;
`legal/licenses/bb-feac1ee-MIT.txt`). `dotenv.ts` is adapted code; the request flow is
re-expressed over Amble's permission prompts. Differences: a built-in tool instead of a plugin
CLI, the destination is confined to the chat's folder, per-device permissions are enforced, and
the agent is not told whether a value was new, changed or unchanged.
