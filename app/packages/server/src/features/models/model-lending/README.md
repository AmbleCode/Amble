> **Retired path (ADR-0146, 2026-11-16):** the Developer role no longer exists. The Developer
> grant, limits and the remote-model Developer path described below are not reachable: bootstrap
> never composes a lending service for Developers, and the remote-models session has no Developer
> principal. The module is kept only for Owner activity/history and stored legacy files.

# Model lending

The lender stores a Developer grant and limits in `model-lending.json` under PASEO_HOME. The separate `model-lending-daily.json` records accepted completions by lender-local date. Both files use atomic private writes. A corrupt file fails startup instead of resetting access.

On first start, the store grants only currently eligible enabled provider definitions when a Developer pairing exists. Without a Developer pairing it starts empty. Later provider changes never repeat this migration. Owner sessions bypass the grant and limits; Developer sessions use the shared service for catalogue visibility, source inference, agent creation, and model changes.
The store marks that initial grant until the Owner first saves a replacement, so the UI can explain why newly added providers are not lent automatically. A daily limit uses `REMOTE_MODEL_LIMIT_REACHED` only for capable clients; older clients receive `REMOTE_MODEL_DENIED`.

The service tracks active source completions across sessions, including Owner use. The Owner activity RPC lists them and pages finished requests newest first. Stop aborts one principal's active requests and returns the existing cancellation result without changing its pairing or grant. Removing a principal stops its requests but keeps its history.

`model-lending-history.json` holds only request identity, principal label, provider, model, timing, outcome, and token counts reported by the provider. It keeps at most 5,000 entries from the last 30 days. A corrupt history file fails startup with `MODEL_LENDING_HISTORY_CORRUPT`; write failures log `MODEL_LENDING_HISTORY_WRITE_FAILED` after the inference reply. Prompt, tool, and output content never enter the history record.

## Remote turns

This part is live: it covers Owner devices, not the retired Developer grant. `assertRemoteTurnAuthority` decides whether a message from another device may run in a chat. Session calls it when a typed, agent-sender or spoken message arrives, before native review, and again through `assertCanRun` at each later turn start (a same-connection retry, an account switch). The sender needs current write access; a Kimi Code plan chat stays on this computer; a personal-account chat needs current host management. It does not require the connection to stay open. Hub relationships and messages queued for later by the shared queue are not covered.

## Lending restrictions

Bootstrap injects a live restriction policy from provider authentication metadata. Identified Codex and Claude native accounts are excluded, including OpenAI/Anthropic account services used through other agents. Provider and model names do not establish restrictions. Explicit API profiles and uncertain sources, including local models and routing, remain available under the owner's clarified policy. Disabled sources remain unavailable. Owner use and adapter support retain their existing authority.

Persisted legacy grant entries remain in Owner settings for removal. `eligibility` supplies safe reasons separately. Saving a restricted grant fails before writing; first-start migration filters it. Developer provider visibility, exact model access, admission and in-flight rechecks intersect the grant with current restrictions, so an account restriction applies to old grants too. Missing policy or metadata permits lending but never creates an Owner grant. The wire response is bounded independently of full host enforcement. Tests inject explicit fake policies for independent grant/limit tests; production never uses those policies.

Existing native agents also recheck lending for direct and shared-queue sends. Session composes the live agent provider/model into policy and supplies a synchronous inference guard to AgentManager, which rechecks it before starting pending foreground turns. This closes legacy subscription-agent reuse and delayed queued execution without restricting stop, history or project reads. Owner sessions bypass this developer guard.
