# bot memory from a connected app

ADR-0349. One reviewed, sealed, read-only operation per Bot, chosen by the Owner, read when saved,
on Read now and about once an hour, kept as at most 4,096 bytes and delivered only through the Bot
tool `read_app_memory` as fenced, untrusted data.

The connections owner (`../connections`) holds every grant: `assertOwnerReadSource` rechecks the
seal, expiry, grants, launch qualification and read-only eligibility, and `readOwnerSource` makes the
single mediated call. This directory owns the choice, the schedule, the bounded copy and delivery.
Authority for a read is the Bot being live, authorized, not paused and with memory on
(`memoryAllowed`). A revoked answer deletes the copy; a failed one keeps it until it is a day old.

The host calls `start()` once and `dispose()` at teardown. State is
`<paseoHome>/song/memory-sources/sources.json`.
