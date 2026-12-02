# Recent prompts

The composer's attachment menu opens **Recent prompts** for an existing, editable
conversation. Search matches the full text of up to 100 already-loaded user
messages, newest first. Selecting a row appends its original text to the current
draft, separated by a blank line. It does not submit, replay attachments, fetch
older history, or persist another copy of conversation content.

`index.ts` is the public entry point. `model.ts` owns selection, identity and text
composition; `use-recent-prompts.ts` owns the snapshot and lifecycle;
`picker.tsx` uses the shared Combobox. The composer injects a timeline read, the
current draft reader, draft replacement and focus. Opening takes a snapshot rather
than subscribing the composer to streamed message changes. Closing, changing host
or conversation, becoming busy/locked, and unmounting retire selection callbacks.

The picker is unavailable for new-agent drafts, read-only conversations and
terminal input, and disabled during processing, submission, attachment work or
voice mode. Existing draft and attachment storage remain owned by the composer.

Tests cover message filtering and identity, exact text preservation, late draft
reads, stale selection rejection, and the actual shared browser picker. Browser
fixtures exercise the desktop popover at narrow and wide widths in both themes;
they do not establish native bottom-sheet or physical-device acceptance.
