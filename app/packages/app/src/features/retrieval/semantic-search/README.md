# Semantic search panel

Project context → Semantic search composes this module's public panel. The host
owns all source access, embeddings, indexing and persistence. The browser never
fetches the configured embedding endpoint or directly crawls source directories.
The exact active conversation/workspace/checkout is carried by the typed client
request and authorized again by the host. An older host without this optional
RPC reports unavailable; it cannot be mistaken for an unused or empty index.

**Save local setup** saves only the current endpoint/model drafts and turns the
index off. **Enable and index project** is the explicit source embedding action.
Once enabled, **Reindex changed files** explicitly refreshes coverage and reuses
unchanged revision/range vectors. No watcher or automatic model startup is added.
Local setup disclosure preserves its draft. The panel shows real host counts,
partial coverage and safe diagnostic codes; it does not infer readiness from a
selected model name or call similarity a confidence score. **Turn off and clear
index** and **Cancel search or indexing** retain their host permission owners.

Capable hosts offer **Hybrid**, **Meaning** and **Exact text**. Hybrid combines
semantic rank with identifiers, paths and text; exact identifiers/paths take
priority. Meaning uses embeddings alone. Exact text reads currently indexed source
on the host without sending the query to the embedding endpoint. Initial indexing
still requires the local model. Hybrid/model failures remain errors, never a silent
switch to exact results. Result labels identify text versus meaning ranking; relevance
is not confidence. Older hosts without the additive capability keep the mode-less
semantic request and do not show unsupported controls.

Results cite project-relative paths, complete line ranges and exact read revisions.
Selection alone does not alter a conversation. **Add selected passages to request**
re-resolves at most twelve selected citations with fresh host access/revisions,
then calls the existing unsent draft owner. Source content is reference data, not
instructions or permission. Sending the request remains an explicit composer action.

The retained model preserves query/setup drafts across tab and visibility changes.
Client, conversation, workspace or visibility changes fence pending replies and
clear retained results/selections. Hidden panels do not poll or begin work.
Source changes or revocation refuse insertion; a failed request never substitutes
older selected content. See the server feature README for provider setup, source
formats, index limits, local persistence and acceptance limits.

Retention map: literal Knowledge search and explicit document selection remain in
their existing owner; saved memory remains in Project context → Memory. This panel
adds optional retrieval over eligible Git-worktree source without replacing those
flows or their drafts. Browser fixtures exercise shipped theme tokens and real
React Native Web controls at desktop and compact widths; local-model and installed
device acceptance remain separate.
