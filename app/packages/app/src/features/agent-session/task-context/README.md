# Task context plan panel

Project context composes `TaskContext` with the current project/workspace/agent,
current client, Memory filesystem client, checkout, visibility and existing `onUse`.
The host's `prepareTaskContext`/`useTaskContext` ports supply real catalog plans.
Missing old-host methods become unavailable; ordinary Memory/Knowledge stay intact.

Prepare selected context and Suggest context are explicit, separate actions.
Selection edits invalidate the preview until prepared again. The panel shows
source scope/revision, reasons, exclusions and byte bounds. Suggestions only use
catalog metadata; nothing automatically loads, enables tools or sends a request.

Memory decisions compose the public persistence contract with current scope,
recall, blocked-conversation and fresh exact-snapshot checks. The source files and
strict brief shape stay unchanged. Add plan to request revalidates both owners
and passes ordinary reference text to the existing unsent-draft callback. Source
changes, revocation, hidden panels and late replies cannot insert stale context.
The keyed composition preserves within-scope form state and isolates other work.

Retention map: skills stay in Skills, decisions and repository scope in Memory,
host guidance/permissions in host admission, request drafts in the existing
composer. No new provider or automatic context-loading preference is introduced.
