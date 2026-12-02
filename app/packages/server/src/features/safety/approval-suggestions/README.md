# Approval suggestions

This feature is implemented
in TypeScript.

`index.ts` exposes `createApprovalSuggestions`, `createApprovalReceiptStore`, the
pure `analyzeApprovalReceipts`, and `createApprovalSuggestionReview`. All storage,
time, authorization, pending-request reads and permission responses are injected.
Importing the module starts no listeners, timers, processes or file operations.

The host's AgentManager records successful permission answers, including denials,
after the provider accepts the response. Rejected or missing requests create no
receipt. Receipt failures emit `APPROVAL_SUGGESTIONS_UNAVAILABLE` and do not change
the original permission outcome. Unscoped/archived projects are excluded. Session
answers receive live owner provenance only with `daemon.manage`, `access.manage`
and `workspace.write`, no Developer/app-only policy and a current remote principal
where applicable. `respond_to_permission` answers carry agent provenance; other
internal paths default to unknown. Neither can seed suggestions.

Receipts retain hashes of project, source and request identity, host time, actor,
decision and a small recognized read-command enum. Arbitrary command/input/output,
titles, descriptions, paths, rule payloads, secrets and denial messages are never
stored. Unsupported commands become null. Identity hashes are pseudonyms, not an
encryption claim. The atomic host-private store is
`$AMBLE_HOME/approval-suggestions/decisions.json`, bounded to 2,000 receipts globally,
200 per project and 30 days. Reads and writes prune expiry; no background cleanup
timer runs. Inactive files may remain until the next operation. Unknown fields,
malformed history and files above 2 MiB fail closed. Host storage is trusted like
the existing permission configuration; this is not isolation from code with full
access to the host user's private directory.

The analyzer requires three distinct host conversations and three distinct native
provider sessions, with one vote per source. Reimporting a provider conversation
or restarting one Amble conversation cannot supply extra votes. Current delegated,
internal and remote-inference contexts are excluded. These are host conversation
identities, not an attestation of independent users or independent task origins.
Agent/unknown decisions, future timestamps and expired receipts cannot count.
Any retained matching denial suppresses the proposal. Replayed receipt identity
does not refresh its time or upgrade its provenance. Eligible rules are exact
`Bash` commands from the read-only Git enum; normalized whitespace never introduces
a wildcard or drops an argument. Destructive operations, shell operators, paths,
environment overrides, scripts, arbitrary tools and unknown providers are excluded.
The full observed command is the narrow prefix: no `:*` or `*` suffix is added.
Proposals expire after 24 hours without fresh independent evidence, and when their
oldest supporting receipt expires. Proposal IDs bind the retained evidence.

## Owner settings hook

`Session.approvalSuggestionsForProject(projectId)` returns session-local
`list()`, `review({proposalId, agentId, requestId})` and
`decide({reviewId, decision: "approve" | "reject"})` operations. A settings adapter
can list proposals, display the exact command, destination, independent source
count and expiry, then request review for a matching live Claude Bash permission.
Show a separate explicit owner action for `decide`. Listing or reviewing grants
nothing. Rejecting a proposal leaves the pending permission unanswered. Review
tokens expire after five minutes, belong to that Session and are consumed once,
including unknown submission outcomes. Session disposal clears them.

Approval forwards one `addRules/allow/projectSettings` update, with exact
`toolName` and `ruleContent`, through `handleAgentPermissionResponse` →
`respondToAgentPermission` → AgentManager → Claude's existing permission-update
adapter. The live project, pending request, exact request fingerprint and owner
are rechecked. `submitted` means this existing flow accepted the response; it is
not independent verification of provider disk persistence. No alternate rule
store, auto-approval evaluator, settings-file writer or grant system exists here.
Unsupported providers never receive synthesized updates.

No new wire protocol or agent decision tool is introduced. Existing permission
responses remain the only rule mutation surface. A client settings screen/RPC
adapter is intentionally not mounted in this worker; the documented Session hook
is ready for that owner to bind with its current request/reply authorization.
Do not expose receipt ingestion, authority objects or `decide` to agent tools.
No existing endpoint, schema, permission mode or denial policy is replaced.

| Existing capability                                | Owner after this change                              | Verification                                               |
| -------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------- |
| Provider permission resolution and follow-up turns | Existing response helper and provider adapters       | Existing permission-response suite                         |
| Persistent allow rules                             | Claude SDK `updatedPermissions` owner                | Exact-payload review test; provider persistence unverified |
| Project/device authorization                       | Existing Session/registries plus live owner proof    | Denial, revocation, scope and stale-request cases          |
| Agent answers                                      | Existing tool, with agent-only receipt provenance    | Provenance forwarding test and analyzer exclusion          |
| Owner decision UI                                  | Existing settings/permission UI; new documented hook | UI adapter and browser/installed acceptance not delivered  |

Diagnostics: `APPROVAL_SUGGESTIONS_DENIED`, `_INVALID`, `_UNAVAILABLE`, `_STALE`,
and `_BUSY`. Errors disclose no provider failure text or source content.
See [validation](VALIDATION.md) and the release test ledger's approval
suggestions entry for attempted checks, inputs, reuse and outstanding validation.
