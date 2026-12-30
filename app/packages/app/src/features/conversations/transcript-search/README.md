# Search messages

The **Search messages** view of Import a conversation → Amble history. It asks every chosen
computer (`history.transcripts.search.request`, only hosts with
`server_info.features.transcriptSearch`) and keeps each one's coverage: offline, needs an update,
failed, or how many chats were searched, are still indexing or have no saved messages. The host
decides what the caller may see; see the server package's `features/conversations/transcript-search`.

Relevance scores from different computers are not comparable, so their rankings take turns.
"Add to message" appends a quoted excerpt with its chat, computer, date and message number to the
open chat's message box; with no chat open it copies the same text.
