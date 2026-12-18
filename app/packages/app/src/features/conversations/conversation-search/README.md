# Conversation search on the History screen

`index.ts` exports the row excerpt, the coverage lines and their types. The host does the
searching and returns the match (`features/conversations/conversation-search` in the server
package); `hooks/use-agent-history.ts` carries it with the query that asked for it.

A match is search-result data and is never stored as part of an agent. The list keeps its date
order while filtered. A host that sends no coverage is shown as searching names, titles and
branches only, and a host that does covers saved message snapshots, not every transcript.
