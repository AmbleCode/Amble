# Approval policy

Host-side policy module for literal Allow/Block rules and the ask/auto/never
approval mode. It is not wired to the wire protocol, RPC routes, settings UI or a
permission owner yet; importing it starts no timers, listeners or file operations.

Adapted conceptually from Rakazo (`elie222/rakazo`, Apache-2.0); implementation is
original Amble code. See root `NOTICE` and `legal/licenses/rakazo-Apache-2.0.txt`.

## API

- `contracts.ts`: strict zod schemas and types for modes, exact rules, settings
  snapshots, requests, contexts and evaluation results. Allow and block lists are each
  bounded to 200 rules.
- `policy.ts`: pure `evaluateApproval({ settings, request, context, now, askedAt? })`
  plus `isApprovalExpired`, `normalizeSite`, `validateRuleValue` and
  `ruleFromDecision`.
- `store.ts`: `createApprovalPolicyStore(directory)` persists one atomic, host-private
  `approval-policy.json` (directory mode 0700, file mode 0600, temp write + rename).
  Files above 1 MiB, malformed JSON, unknown fields, non-canonical rule values and
  mismatched rule decisions fail closed with `APPROVAL_POLICY_UNAVAILABLE` and are not
  overwritten.
- `index.ts`: re-exports the module and provides `createApprovalPolicyService({ store,
  now? })` with `read()`, `setMode(mode)`, `addRule({ kind, value, decision })`,
  `removeRule(id)` and `evaluate(input)`. Every accepted mutation returns the updated
  snapshot and replaces `revision` with a new opaque SHA-256 digest.

## Exact evaluation rules

Rules match by exact `tool` name (case-sensitive tool string) or exact `site`
hostname. Site input is normalized to a lowercase hostname without scheme, path or
port; stored site rules must already be canonical. Wildcards (`*`, `?`) and regex-like
values are rejected. There are no implicit prefixes or suffixes.

Precedence, in order:

1. A matching `block` rule always returns `block`, including in `never` mode and even
   when an `allow` rule also matches.
2. A matching `allow` rule returns `allow` unless blocked, including when `outsideText`
   is true.
3. When `outsideText` is true and no explicit allow matched, the result is `ask`
   (reason `outside_text`) in every mode. Outside content never authorizes, and the
   policy does not refuse merely because of outside text.
4. Otherwise mode `never` returns `allow` (never asks), mode `auto` returns `allow`,
   and mode `ask` returns `ask`.

Ask expiry:

- Unattended asks (`context.attended === false`) include
  `expiresAt = now + 30 * 60 * 1000`. Attended asks omit `expiresAt`.
- `isApprovalExpired(askedAt, now)` is true at and after the 30-minute boundary and
  for non-finite timestamps.
- When `askedAt` is supplied for an existing ask, a fresh ask keeps
  `expiresAt = askedAt + 30 minutes`. An expired ask returns `ask` with
  `expired: true` and a fresh expiry window from `now` for unattended contexts; it is
  never converted into an allow.

## Integration hooks

A permission/approval owner should call `service.evaluate({ request, context,
askedAt? })` or `evaluateApproval(...)` before prompting the person or running a
gated tool. Set `context.attended` from whether the ask can reach an attending person,
and set `context.outsideText` when the request originates from untrusted external
content. Treat `block` as refusal, `allow` as proceed without asking, and `ask` as
prompt the owner (pass the original `askedAt` when re-checking an existing pending
ask). Create exact rules only from an explicit owner decision through `addRule` or
`ruleFromDecision`; do not let agent tools write rules. Pass a host-private directory
such as the host's approval-policy data directory to `createApprovalPolicyStore`; do
not store this file in a project-controlled folder.

## Deliberately not mounted

No wire protocol message, RPC/session method, settings screen, agent-facing tool,
automatic approval intercept, background expiry timer or migration is added here. The
existing permission and approval owners must opt in and enforce host authorization
before exposing mutation methods to a client.
