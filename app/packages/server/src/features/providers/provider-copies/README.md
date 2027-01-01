# Provider copies as accounts

A provider copy with its own folder and a subscription sign-in is one account. The provider's own
CLI signs in to that folder and keeps the login fresh; Amble never holds its tokens.

On top of that folder, Amble's account choosing applies unchanged:

- the copy reports its own folder as its switching identity, so it is not merged with the default
  account;
- once signed in it is mirrored into the credential pool (ADR-0208), which gives it priority,
  rotation strategy, benches, the `dead` state and **Reset status**;
- Automatic switching and Amble Routing can move to it, and new chats rank it by account room.

A copy that is not signed in is never switched to. A copy that uses an API key or an OAuth token
saved in its settings is not an account here; API keys for switching stay in the pool.

## Removing a copy

A copy that a conversation uses cannot be removed. Removing one deletes its folder, conversations
included, only for a client that says so (`provider_copy_removal_v1`); for an older client
`removal.ts` moves the folder to `providers/<id>.removed-<time>`.
