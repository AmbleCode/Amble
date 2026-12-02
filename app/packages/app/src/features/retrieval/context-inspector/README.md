# Context inspection

Runtime diagnostics are shown in Project context → Inspect, together with the existing
bounded metadata-only project discovery. The context-meter details no longer have an
Inspect Context button (removed 2026-11-25); they show the token count beside the
percentage used and the Compact now action directly (fork removed from the meter
2026-11-27; it stays in the chat's message and turn actions). The panel consumes the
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

Historical (October 29, before the button was removed): context-meter > **Inspect Context** revealed both
the former Manage context actions and runtime diagnostics in one disclosure.
Provider identity, compact/fork actions, unavailable reasons and checkpoint
coverage remain in context-controls; diagnostics remain in this feature. Usage
cards and Project context > Inspect retain their existing entry points. The
context-controls browser suite exercises this shared composition at 320/1280 in
light/dark, action-free inspection and chat-switch reset. Its controller unit
suite retains permission denials and pending operations across disclosure toggles.
The November 27 change keeps only Compact now in the meter; the fork and handoff
copy, checkpoint coverage and provider heading are gone from that panel.
