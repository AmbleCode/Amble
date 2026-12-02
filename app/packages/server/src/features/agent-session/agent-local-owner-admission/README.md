# Local owner turn admission

`durableLocalOwnerTurn` is a pure host composition gate for an ordinary explicit
user message from the fully authorized local owner. Session computes its input
from current transport, actor, target and permissions. Remote sessions, agent
messages, Manager admission, foreign workers and remote inference keep their
existing authority. Missing automation, agent-management or workspace permission
returns no provenance.

The returned bit is host-only, stripped before provider dispatch, and changes only
the inferred restart intent of the newly admitted turn. It does not clear stored
session-only markers, invent a device principal, change a responsibility lease or
authorize a provider/tool action. Goals and other intrinsically session-bound
continuations remain session-bound. Responsibility creation still independently
checks original owner, model, workspace, sources and current full-owner authority.

Unit and actual-manager/host regressions are required. No installed or real-service
acceptance follows from this helper.
