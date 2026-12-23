# Conversation handoff

Bring selected consumer-chat context into a new agent session through **Import a conversation →
File or text**. The default **Choose app** uses automatic discovery for locally supported agent
histories; consumer web/app history availability is explained there. Native Claude Code, Codex and other provider sessions stay in **Agent sessions**;
their existing import owner retains session/account/workspace binding. **Amble history** remains a
history browser whose existing recovery owner determines whether a chat can resume.

Consumer ChatGPT and Claude web/app chats have no native coding-agent session handle. This feature
accepts pasted conversation text or JSON, or an explicitly selected JSON/text/ZIP export file,
lets you search titles and select one conversation, review/edit its context,
choose a project and agent, and supply the next request. **Continue with this context** explicitly
creates a new session using the existing host `createAgent` owner. Model/account/approval defaults
remain with that owner; export metadata cannot change them. The full-message disclosure shows the
exact initial prompt being sent. Opening, reviewing or switching tabs sends nothing.

The parser supports text, ChatGPT `mapping` exports (the `current_node` branch, or an unambiguous
single branch), Claude `chat_messages`, Grok `conversation`/`responses` rows, and generic role/content `messages`. These are bounded
formats covered by fixtures, rather than a guarantee for every vendor export revision. Ambiguous,
broken or cyclic ChatGPT branches are rejected. Images, files, tool/system output and alternate
branches are omitted with a visible explanation; unsupported conversations are counted. There is
no HTML parser, shared-link fetch, account scraping, credential import,
automatic synchronization or conversion into native provider history.

[ChatGPT data export](https://help.openai.com/en/articles/7260999-how-do-i-export-my-chatgpt-history-and-data)
and [Claude data export](https://support.claude.com/en/articles/9450526-export-your-claude-data)
remain in those products. **Open export file** uses the existing Electron/browser/Expo picker;
select one JSON, text or ZIP file. The raw bytes stay local and are never sent as an attachment.
Large exports must be narrowed to supported conversation data: each parser input is limited to 2 million characters, 500
conversations and 10,000 message nodes per conversation. Context is limited to 24,000 characters;
longer conversations produce an explicitly marked, editable recent-text preview. The next request
is limited to 8,000 characters. The original raw export is kept only in the open client form; only
the selected reviewed context, source/title and next request enter the created agent's history.

ZIP intake uses [fflate](https://github.com/101arrowz/fflate), an existing MIT-licensed pure
JavaScript dependency, declared directly by this client. Amble validates central-directory and
local entry metadata before bounded streaming decompression. Limits: 20 MiB compressed/read
bytes, 2,000 archive entries, 64 MiB declared expanded bytes, 8 MiB candidate text across entries,
4 MiB per text entry and 500 total supported conversations. Actual expansion and CRC must match
declarations. Unsafe/duplicate paths, symlinks, encryption, ZIP64 and split archives are denied;
nothing is extracted to disk. JSON entries are format-detected; text/Markdown entries must have
chat/conversation/transcript names. Account metadata, HTML, attachments and unrelated text are
omitted with a count. Browser/native known-size metadata is checked before reading; Electron
uses the existing managed-copy byte size before reading base64 into the renderer. File reads
also recheck actual bytes. The Electron owner can create a managed disk copy before the size
denial; bounded intake removes its own managed copy after either read success or failure.
This feature does not add a new desktop filesystem transport.

The plain form model survives source-tab disclosure and background catalog updates. Closing the
sheet or changing host/project disposes it; late file reads or session responses cannot update the new scope. Pending
requests block duplicate submission. An unchanged retry uses the existing creation idempotency
key, including across reconnect/catalog refresh. A loading or unsupported catalog blocks sending;
an unavailable provider or project retains its visible selection and requires recovery or an
explicit replacement, rather than silently redirecting the request. The renderer keeps editing surfaces separate from committed state and revision-keys
programmatic review replacements, so the displayed context matches the payload.

Tests cover branch selection, bounds, exact context, omitted metadata, invalid edits, duplicates,
retry identity and stale-scope disposal. Browser fixtures exercise the shipped controls/editors with
real theme tokens at desktop and compact widths. They are component/browser evidence; installed
provider, live account, native-device and release acceptance require their own checks.

Readiness and full-message rendering use the current state/catalog snapshots,
shared with submission validation. Reading these values through methods on a
stable model would let React Compiler cache them across edits. The completed
real-app file-import regression checks that Continue becomes enabled, a displayed
preview changes with later edits, and the saved canonical user message equals
that preview. See [the validation follow-up](../../../../../../docs/implementation/import-conversation-validation-20261003.md).
