# Context inspection

Runtime diagnostics are shown in Project context → Inspect, together with the existing
bounded metadata-only project discovery. The context-meter details no longer have an
Inspect Context button (removed 2026-11-25); they show the token count beside the
percentage used and no actions (Compact now was removed 2026-12-12; fork stays in
the chat's message and turn actions). The panel consumes the
selected agent's authorized runtime snapshot. No provider starts for inspection.

`inspectContext` binds the native report to the current provider/session through
the compatibility feature's strict public runtime reader. Runtime-reported and
configured models remain labeled separately. Instruction source reports,
discovered files, available/enabled skills, observed invocations, configured tools
and historical tool outcomes do not imply loading, current health or permission.
Unknown native memory loading stays unknown. The existing host-recorded Amble
handoff state is displayed without inventing an unreported timestamp or copying
the summary; handoff controls and navigation retain their existing owner. The latest compaction is
labeled as visible conversation history; missing history is not proof none ran.
No per-file token attribution is calculated from the existing aggregate meter.

Project discovery uses the existing compatibility scanner and filesystem gateway,
only after an explicit action. Client/cwd/visibility changes invalidate in-flight
results; the panel owns no timer or watcher. The meter offers runtime evidence
without performing filesystem discovery. The sheet keeps project/computer scope
and the existing Memory/Knowledge explicit-recall owners.

Unit tests cover provider/session binding, model provenance and historical
compaction. Project-memory's integrated themed browser suite covers the reachable
Inspect tab and honest loading/discovery labels. Browser fixtures are source/UI
evidence, not installed-provider or physical-device acceptance.

The context meter's details hold no actions. Compaction is the provider's own `/compact`
command, typed in the composer. Usage cards and Project context > Inspect keep their entry
points.
