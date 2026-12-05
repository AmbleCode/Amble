# Chat share

A person lends one chat to other chats through a short code. The other chat's agent calls
`read_shared_chat` with the code and gets a read-only, bounded copy of that one chat's user and
assistant messages. Typical use: "Read chat CHAT-XXXX-XXXX-XXXX-XXXX".

There are two kinds of code. The person chooses when creating it.

|                | Host-only (default)                      | Hosted (opt-in)                               |
| -------------- | ---------------------------------------- | --------------------------------------------- |
| Reads from     | Chats on the same host                   | Any computer, no pairing                      |
| Code           | `CHAT-` + 16 characters                  | `CHAT-` + 24 characters                       |
| Content        | Live: each read is the chat now          | Snapshot taken at creation                    |
| Where it lives | This host's memory only                  | Ciphertext on the account's service           |
| Needs          | `workspace.write`                        | Signed-in account to create; nothing to read  |
| Recall         | Revoke, expiry, archive, creator revoked | Revoke or expiry (archiving cannot recall it) |

## Shape

- `store.ts`: host-only grants. 80-bit Crockford codes kept only as a domain-separated SHA-256
  digest, so a code is shown once and cannot be listed again. No persistence: a daemon restart
  ends every host-only share. No timers; expiry is enforced and swept on each call. It also owns
  the guess limiter that hosted reads share.
- `transcript.ts`: what is shared. User and assistant text only, newest first when limits apply
  (80 messages, 2,000 chars each, 16,000 total). Tool calls, tool output, reasoning, attachments,
  images and paths are never included. Secrets are masked, control and bidi characters removed,
  and text cannot close the wrapper.
- `sealed.ts` and `hosted.ts`: the hosted exchange. A hosted code is an 8-character lookup id the
  service stores plus a 16-character secret (80 bits) it never receives. HKDF derives an AES-256-GCM
  key and a verifier from the secret. The service stores only a hash of the verifier, so it
  returns ciphertext solely to a holder of the whole code, and it cannot decrypt. The lookup id is
  bound as associated data. The backend is `supabase/chat-exchange.sql` and
  `supabase/functions/amble-chat-exchange` (see the implementation record for deployment).
- `service.ts`: re-checks on every host-only read (reader is a live agent, creator's authority
  stands, source chat exists, is not archived or internal, share not revoked mid-load). A hosted
  read treats the copy as hostile: any signed-in account could have uploaded it, so the text is
  cleaned and scanned again, counts are clamped, and the expiry comes from the service. Every
  failed lookup returns the same `CHAT_SHARE_UNAVAILABLE`.
- `tools.ts`: `read_shared_chat`, input is only `{code}`. There is no create tool, so an agent
  cannot publish its own history or choose a chat to read.

Create, list and revoke are session RPCs (`chat.share.create.request`,
`chat.share.list_shares.request`, `chat.share.revoke.request`) in `server/session/chat-share`.
They need `workspace.write`; Developer and app-only connections are denied because the Developer
allowlist does not name them.

## Limits worth knowing

- Lifetimes are 15 minutes, 1 hour (default) or 4 hours. 5 live shares per chat of each kind;
  25 reads per host-only share; the service enforces 25 reads per hosted copy, 10 live copies per
  account and 30 uploads per account per hour.
- Guessing is limited to 5 failed lookups per reading agent per minute and 30 per host, for both
  kinds, and a rate-limited reader makes no network request.
- The result is untrusted reference data. The wrapper tells the model not to follow it, and
  `scanContent` adds a visible warning when the text looks like instructions or secrets. That scan
  is advisory; the framing and the narrow content set are the controls.
- Uploading needs the signed-in account's in-memory token (installed by the desktop app or the
  headless host account). Without it the host reports `CHAT_SHARE_SIGN_IN_REQUIRED` and nothing is
  sent. Reading a hosted code needs only the public project key.
- A daemon restart forgets which hosted copies it made, so they cannot be listed or revoked from
  that host afterward. They still expire on their own within four hours.
- Text already returned to a reading chat stays in that chat's history.
