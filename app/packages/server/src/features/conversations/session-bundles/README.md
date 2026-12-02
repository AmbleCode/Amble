# Session bundle host boundary

There is no parallel export route or filesystem service. The client composes the
existing authorized host conversation directory, timeline and checkout diff
reads. Summary generation also composes the full-history fork and ordinary
create/wait/cancel/archive workflow for an independent task using the user's
connected provider/model. `authorization.test.ts` exercises their real `SessionAuthorization` and
Owner authority (the Developer policy is retired, ADR-0146): app-only denial, revoked authority and project
isolation. Existing outgoing developer filtering remains authoritative.

The portable codec and preview live in the app's `features/conversations/session-bundles`;
nothing here reads credentials, arbitrary files, resumes imported sessions,
executes imported commands or applies patches. No shared protocol registration
or version bump is required.

The [summary implementation record](../../../../../../docs/implementation/session-handoff-summary-20261006.md)
documents lifecycle, retained transcript export, old-host fallback and test limits.
