# Plugin API additions

Two optional members on the server plugin context, reached through the unified Plugins surface
(ADR-0088, ADR-0194).

- `redactText(text, { extraPatterns? })`: pure, in-process secret scrubber for text a plugin stores
  or uploads. Sentinels (`[REDACTED:kind]`), never partial masks. Best effort, not a proof.
- `registerIdleTask({ name, run, intervalHours, minIdleHours?, firstRun? })`: runs a plugin job
  when the host has been idle. Runs inside the plugin process, so `pluginsEnabled`, trust and the
  plugin lifecycle gate it; the task gets plain data only. State is
  `<plugin data dir>/idle-tasks/<name>.json`; set `"paused": true` to stop a task. Idle means no
  `agent_update` seen by this plugin's connection for `minIdleHours` (default 2); interval floor 1 h.
  Needs a data directory; throws without one.

Not ported: `fork_session` and `post_llm_call` `review_signals`; see ADR-0194.
