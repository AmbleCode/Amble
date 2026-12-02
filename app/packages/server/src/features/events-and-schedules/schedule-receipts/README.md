# Canonical schedule receipts

Public entry: `index.ts`. The existing ScheduleService reports committed run
metadata. This adapter records notification markers in the original canonical
conversation without a hidden prompt, summary, model or alternate run owner.

Markers bind schedule ID, run ID and saved status; the current exact original
workspace/owner and host authority are rechecked. Deduplication reads committed
timeline rows, so lost acknowledgements and explicit metadata replay cannot start
a provider or duplicate a known marker. Terminal delivery reconstructs an absent
start marker from the same stored run, labelled as a recorded attempt rather than
provider acceptance. Raw provider errors/output are never copied into notifications.

Bootstrap owns current principal/project checks and directly uses the inert
`loadStoredAgentHistory` owner, rather than a general provider history resume.
Append acknowledgment waits for the exact committed notification row and rechecks
the original scope at its synchronous write boundary. Historical runs missing
their original workspace are unavailable,
not inferred from a current agent. Provider/history/type/architecture checks and
focused writer regressions remain unrun pending resource admission.
