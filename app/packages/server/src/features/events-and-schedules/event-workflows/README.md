# Reviewed event workflows

Public entry `index.ts`. This feature composes the retained script responsibility
capture and claim owner, normal Session agent creation/first-turn admission,
AgentManager budgets, AgentStorage and ordinary Activity updates. It does not
construct another controller, runtime manager, orchestrator or provider.

`service.ts` serializes saved review/explicit enable and observed claims. Each
failure receives a durable proposal/agent/request identity before creation. Limits
persist before the first turn. Unknown outcomes never retry creation or dispatch;
reconciliation only inspects retained identities. The original unsent-draft path
remains available for unclaimed proposals, with copy recovery for handoffs.

`composition.ts` receives the authenticated Session and existing owners through
ports. It captures the requesting source's lifetime signal, retains normal delivery
context for background creation and checks current actor/grants/approved workspace,
registered script, configuration and model admission. Session preserves its existing
1 MiB Developer output queue and every final authorization/cleanup check. Scope,
configuration or connection invalidation disposes admission. Monitoring remains
connected-session only; offline events remain unknown. No source paths, commands,
credentials or private configuration hashes are projected.

`configuration.ts` hashes the retained conversation configuration, host provider
definition and exact effective registered script. Account/provider/model/permissions,
prompt/scope/bounds/source changes require a new saved review. Custom provider options
and per-conversation MCP configuration are unavailable; the manual path remains.
Running time is mandatory. Native cost bounds are unsupported; managed cost bounds
use completed `amble-ai` request deltas only, excluding unknown/helpers/in-flight spend.
These are cancellation thresholds, never billing hard caps.

`persistence.ts` owns private bounded atomic-rename journals supplied by daemon
composition, with a 64 KiB/100-identity cap and fail-closed corrupt-state handling.
One-daemon compare/save does not claim distributed locking or power-loss durability.

Protocol adds a negotiated `eventWorkflows` capability, optional workflow actions on
the existing enable RPC and optional workflow projection on existing snapshots.
Older peers keep the manual proposal/draft flow. Root owns metadata/provenance.
