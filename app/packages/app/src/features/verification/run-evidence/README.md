# Run evidence presentation

Public entry: `index.ts`. `RunEvidencePanel` composes an authorized projected
record inside Activity/Review result. Refresh and existing check/review openers
are injected. `openScopedEvidenceModel` owns one initial read plus explicit
refreshes, aborts hidden/replaced reads and clears data when access is removed.
It never polls, runs inference, launches checks, acknowledges a task or completes
a goal. Host guards remain mandatory; `canRead` is a presentation gate only.

The view projection is structural, allowing the coordinator's additive wire
contract to supply it without importing host code. It preserves request and
computer/project/workspace/agent/run context, producer/reviewer, source/policy,
context plan, actual receipts, missing usage and exact safe blockers. Ordinary
task settlement does not display goal completion or assertion success.
The actual Run ID is selectable, wraps at compact widths and copies through the
existing clipboard action owner. Copy feedback is fenced to that identity. This
lets the learning publication owner validate the exact run without another ID.

| Existing behavior          | Retained destination/owner            | Evidence                |
| -------------------------- | ------------------------------------- | ----------------------- |
| Check/review details       | Injected existing result openers      | panel browser fixture   |
| Task, goal and usage state | Host record; distinct labels          | panel browser fixture   |
| Refresh and run selection  | Scoped model and existing destination | model race/denial tests |
| Old computer support       | Explicit update/unavailable state     | browser fixture         |

Desktop/compact real product composition and installed/remote acceptance remain
coordinator checks. Browser fixtures do not establish those claims.
